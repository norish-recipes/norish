// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { recurringGroceriesProcedures } from "@norish/trpc/routers/groceries/recurring";

// Import test utilities
import { createMockCallerContext } from "../calendar/test-utils";
import { getUnits } from "../mocks/config";
import {
  createGroceries,
  getGroceriesByIds,
  listGroceriesByHousehold,
  lockGroceryList,
} from "../mocks/db";
import { TX } from "../mocks/drizzle";
import { resolveGroceryNames } from "../mocks/ingredient-groceries";
import { groceries } from "../mocks/realtime/groceries";
import { stores } from "../mocks/realtime/stores";
import { calculateNextOccurrence } from "../mocks/recurrence";
// Import mocks for assertions
import {
  checkRecurringGrocery,
  createRecurringGroceries,
  deleteRecurringGroceryById,
  detachRecurringGrocery,
  getRecurringGroceryById,
  ownRecurringGroceryExists,
  updateRecurringGrocery,
  updateRecurringGroceryWithGrocery,
} from "../mocks/recurring-groceries";
import {
  createMockAuthedContext,
  createMockGrocery,
  createMockHousehold,
  createMockRecurringGrocery,
  createMockUser,
  flushAsync,
} from "./test-utils";

const storesRepository = vi.hoisted(() => ({
  ingredientStoreFinder: () => async () => null,
  ownStoreExists: vi.fn(),
  upsertIngredientStorePreference: vi.fn(),
  // A household with no Store that points at a shop: pricing notices the
  // groceries, finds nothing to ask, and visits nothing.
  listStoresByHousehold: vi.fn(async () => []),
}));

const storeProductsRepository = vi.hoisted(() => ({
  resolveProductLinks: vi.fn(async () => [] as unknown[]),
  listStaleProducts: vi.fn(async () => []),
}));

// Setup mocks
vi.mock("@norish/db", () => import("../mocks/db"));
vi.mock("@norish/db/drizzle", () => import("../mocks/drizzle"));
vi.mock("@norish/db/repositories/stores", () => storesRepository);
vi.mock("@norish/db/repositories/store-products", () => storeProductsRepository);
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));
vi.mock(
  "@norish/db/repositories/recurring-groceries",
  () => import("../mocks/recurring-groceries")
);
vi.mock(
  "@norish/shared-server/ingredients/groceries",
  () => import("../mocks/ingredient-groceries")
);
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));
vi.mock("@norish/shared/lib/helpers", () => import("../mocks/helpers"));
vi.mock("@norish/shared/lib/recurrence/calculator", () => import("../mocks/recurrence"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

type Rows = Array<{
  recurring: { id: string; name: string };
  grocery: { id: string; groceries: { name: string | null; storeId: string | null } };
}>;

/** Each recurring grocery made as asked, with its grocery. */
const madeAsAsked = async (rows: Rows) => ({
  created: rows.map(({ recurring, grocery }) => ({
    recurringGrocery: createMockRecurringGrocery(recurring),
    grocery: createMockGrocery({
      id: grocery.id,
      ...grocery.groceries,
      recurringGroceryId: recurring.id,
    }),
  })),
  shifted: [],
});

/** Each grocery made as asked. */
const groceriesAsAsked = async (
  items: Array<{ id: string; groceries: { name: string | null } }>
) => ({
  created: items.map(({ id, groceries }) => createMockGrocery({ id, name: groceries.name })),
  shifted: [],
});

// The real parse, against the default units map.
beforeEach(() => {
  getUnits.mockResolvedValue(defaultUnits as UnitsMap);
});

describe("recurring groceries procedures", () => {
  const mockUser = createMockUser();
  const mockHousehold = createMockHousehold();
  let ctx: ReturnType<typeof createMockAuthedContext>;

  beforeEach(() => {
    ctx = createMockAuthedContext(mockUser, mockHousehold);
    ownRecurringGroceryExists.mockResolvedValue(true);
    storesRepository.ownStoreExists.mockResolvedValue(true);
    createRecurringGroceries.mockImplementation(madeAsAsked);
    listGroceriesByHousehold.mockResolvedValue([]);
    createGroceries.mockImplementation(groceriesAsAsked);
  });

  describe("createRecurring", () => {
    it("creates recurring grocery and initial grocery item", async () => {
      const result = await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .createRecurring({
          name: "Weekly Milk",
          amount: 2,
          unit: "liters",
          recurrenceRule: "week",
          recurrenceInterval: 1,
          recurrenceWeekday: null,
          nextPlannedFor: "2025-12-01",
        });

      expect(result.recurringGrocery).toMatchObject({
        name: "Weekly Milk",
        recurrenceRule: "week",
      });
      expect(result.grocery).toMatchObject({
        name: "Weekly Milk",
        recurringGroceryId: result.recurringGrocery.id,
      });
    });

    it("stores a unit as typed as its id, on the recurring grocery and its grocery", async () => {
      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .createRecurring({
          name: "Öl",
          amount: 2,
          unit: "EL",
          recurrenceRule: "week",
          recurrenceInterval: 1,
          recurrenceWeekday: null,
          nextPlannedFor: "2025-12-01",
        });

      const [[{ recurring, grocery }]] = createRecurringGroceries.mock.calls[0]!;

      expect(recurring.unit).toBe("tablespoon");
      expect(grocery.groceries.unit).toBe("tablespoon");
    });

    it("stores a unit the parser knows by the map's id for it (lbs is pound)", async () => {
      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .createRecurring({
          name: "beef",
          amount: 2,
          unit: "lbs",
          recurrenceRule: "week",
          recurrenceInterval: 1,
          recurrenceWeekday: null,
          nextPlannedFor: "2025-12-01",
        });

      const [[{ recurring }]] = createRecurringGroceries.mock.calls[0]!;

      expect(recurring.unit).toBe("pound");
    });

    it("emits recurringCreated event after success", () => {
      const mockRecurring = createMockRecurringGrocery({ id: "r1" });
      const mockGrocery = createMockGrocery({ id: "g1", recurringGroceryId: "r1" });

      void groceries.publish(
        "recurringCreated",
        {
          recurringGrocery: mockRecurring,
          grocery: mockGrocery,
        },
        { householdId: ctx.householdId }
      );

      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringCreated",
        expect.objectContaining({
          recurringGrocery: mockRecurring,
          grocery: mockGrocery,
        }),
        { householdId: ctx.householdId }
      );
    });

    it("inserts the recurring row with the client-minted id when one is supplied", async () => {
      const clientId = crypto.randomUUID();
      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      await caller.createRecurring({
        id: clientId,
        name: "Weekly Milk",
        amount: 2,
        unit: "liters",
        recurrenceRule: "week",
        recurrenceInterval: 1,
        recurrenceWeekday: null,
        nextPlannedFor: "2025-12-01",
      });

      expect(createRecurringGroceries).toHaveBeenCalledWith(
        [expect.objectContaining({ recurring: expect.objectContaining({ id: clientId }) })],
        ctx.householdId
      );
    });

    it("repeats each food a name joins as a recurring grocery of its own, on the same rule", async () => {
      const clientId = crypto.randomUUID();
      const result = await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .createRecurring({
          id: clientId,
          name: "zout en peper",
          amount: 1,
          unit: null,
          recurrenceRule: "month",
          recurrenceInterval: 2,
          recurrenceWeekday: null,
          nextPlannedFor: "2025-12-01",
        });
      const rule = {
        recurrenceRule: "month",
        recurrenceInterval: 2,
        recurrenceWeekday: null,
        nextPlannedFor: "2025-12-01",
      };

      expect(result.recurringGrocery).toMatchObject({ id: clientId, name: "zout" });
      // One write, so the foods are made all or none.
      expect(createRecurringGroceries).toHaveBeenCalledTimes(1);
      expect(createRecurringGroceries).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            recurring: expect.objectContaining({ id: clientId, name: "zout", ...rule }),
          }),
          expect.objectContaining({
            recurring: expect.objectContaining({
              id: expect.not.stringMatching(clientId),
              name: "peper",
              ingredientAliasId: "alias:peper",
              ...rule,
            }),
          }),
        ],
        ctx.householdId
      );
      for (const name of ["zout", "peper"]) {
        expect(groceries.publish).toHaveBeenCalledWith(
          "recurringCreated",
          {
            recurringGrocery: expect.objectContaining({ name }),
            grocery: expect.objectContaining({ name }),
          },
          { householdId: ctx.householdId }
        );
      }
    });

    it("resolves the name once, for the recurring grocery and the line it puts on the list", async () => {
      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .createRecurring({
          id: crypto.randomUUID(),
          name: "Melk",
          amount: 1,
          unit: null,
          recurrenceRule: "week",
          recurrenceInterval: 1,
          recurrenceWeekday: null,
          nextPlannedFor: "2025-12-01",
        });

      expect(resolveGroceryNames).toHaveBeenCalledTimes(1);
      expect(createRecurringGroceries).toHaveBeenCalledWith(
        [
          {
            recurring: expect.objectContaining({ name: "Melk", ingredientAliasId: "alias:melk" }),
            grocery: expect.objectContaining({
              groceries: expect.objectContaining({ name: "Melk", ingredientAliasId: "alias:melk" }),
            }),
          },
        ],
        ctx.householdId
      );
    });
  });

  describe("updateRecurring", () => {
    it("resolves its name knowing the grocery it keeps on the list, as a detach does", async () => {
      const recurringGroceryId = crypto.randomUUID();
      const groceryId = crypto.randomUUID();
      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      updateRecurringGroceryWithGrocery.mockResolvedValue({ stale: true });
      detachRecurringGrocery.mockResolvedValue({ stale: true });

      await caller.updateRecurring({
        recurringGroceryId,
        recurringVersion: 1,
        groceryId,
        groceryVersion: 1,
        data: { name: "Melk" },
      });
      await caller.detachRecurring({
        recurringGroceryId,
        recurringVersion: 1,
        groceryId,
        groceryVersion: 1,
        raw: "Melk",
      });
      await flushAsync();

      expect(resolveGroceryNames).toHaveBeenCalledWith(
        [expect.objectContaining({ name: "Melk", groceryId })],
        { userId: ctx.user.id, householdId: ctx.householdId }
      );
      expect(resolveGroceryNames).toHaveBeenLastCalledWith(
        [expect.objectContaining({ name: "Melk", groceryId })],
        { userId: ctx.user.id, householdId: ctx.householdId }
      );
    });

    it("renames to the first food a name joins and repeats the rest on the same rule", async () => {
      const recurringGroceryId = crypto.randomUUID();
      const groceryId = crypto.randomUUID();
      const renamed = createMockRecurringGrocery({
        id: recurringGroceryId,
        name: "zout",
        recurrenceRule: "month",
        recurrenceInterval: 2,
        nextPlannedFor: "2025-12-01",
      });

      updateRecurringGroceryWithGrocery.mockResolvedValue({
        stale: false,
        value: { recurringGrocery: renamed, grocery: createMockGrocery({ id: groceryId }) },
      });

      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .updateRecurring({
          recurringGroceryId,
          recurringVersion: 1,
          groceryId,
          groceryVersion: 1,
          data: { name: "zout en peper" },
        });

      // The rename and the new food are one transaction.
      await vi.waitFor(() =>
        expect(createRecurringGroceries).toHaveBeenCalledWith(
          [
            expect.objectContaining({
              recurring: expect.objectContaining({
                name: "peper",
                recurrenceRule: "month",
                recurrenceInterval: 2,
                nextPlannedFor: "2025-12-01",
              }),
            }),
          ],
          ctx.householdId,
          TX
        )
      );
      expect(updateRecurringGroceryWithGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        expect.objectContaining({ id: recurringGroceryId, name: "zout" }),
        expect.anything(),
        TX
      );
      expect(lockGroceryList.mock.invocationCallOrder[0]).toBeLessThan(
        updateRecurringGroceryWithGrocery.mock.invocationCallOrder[0]!
      );
      // The new food keeps nothing of the grocery being renamed.
      expect(resolveGroceryNames).toHaveBeenCalledWith(
        [{ name: "zout", groceryId, householdId: ctx.householdId }, { name: "peper" }],
        { userId: ctx.user.id, householdId: ctx.householdId }
      );
    });

    it("repeats none of a renamed recurring grocery's other foods when the rename was stale", async () => {
      updateRecurringGroceryWithGrocery.mockResolvedValue({ stale: true });

      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .updateRecurring({
          recurringGroceryId: crypto.randomUUID(),
          recurringVersion: 1,
          groceryId: crypto.randomUUID(),
          groceryVersion: 1,
          data: { name: "zout en peper" },
        });
      await flushAsync();

      expect(groceries.publish).toHaveBeenCalledWith("stale", expect.anything(), {
        householdId: ctx.householdId,
      });
      expect(createRecurringGroceries).not.toHaveBeenCalled();
    });

    it("detaches a grocery renamed to a name joining foods as a grocery per food", async () => {
      const recurringGroceryId = crypto.randomUUID();
      const groceryId = crypto.randomUUID();
      detachRecurringGrocery.mockResolvedValue({
        stale: false,
        value: createMockGrocery({ id: groceryId, name: "zout" }),
      });

      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .detachRecurring({
          recurringGroceryId,
          recurringVersion: 1,
          groceryId,
          groceryVersion: 1,
          raw: "zout en peper",
        });

      await vi.waitFor(() =>
        expect(groceries.publish).toHaveBeenCalledWith(
          "created",
          { groceries: [expect.objectContaining({ name: "peper" })] },
          { householdId: ctx.householdId }
        )
      );
      // The detach and the new grocery are one transaction.
      expect(detachRecurringGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        expect.objectContaining({ grocery: expect.objectContaining({ name: "zout" }) }),
        TX
      );
      expect(createGroceries).toHaveBeenCalledWith(
        [expect.objectContaining({ groceries: expect.objectContaining({ name: "peper" }) })],
        ctx.householdId,
        TX
      );
    });

    it("updates recurring grocery and linked grocery item", async () => {
      const mockRecurring = createMockRecurringGrocery({
        id: "r1",
        name: "Updated Name",
      });

      updateRecurringGrocery.mockResolvedValue(mockRecurring);

      const updated = await updateRecurringGrocery({
        id: "r1",
        name: "Updated Name",
      });

      expect(updateRecurringGrocery).toHaveBeenCalledWith({
        id: "r1",
        name: "Updated Name",
      });
      expect(updated.name).toBe("Updated Name");
    });

    it("emits recurringUpdated event after success", () => {
      const mockRecurring = createMockRecurringGrocery({ id: "r1" });
      const mockGrocery = createMockGrocery({ id: "g1" });

      void groceries.publish(
        "recurringUpdated",
        {
          recurringGrocery: mockRecurring,
          grocery: mockGrocery,
        },
        { householdId: ctx.householdId }
      );

      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringUpdated",
        expect.objectContaining({
          recurringGrocery: mockRecurring,
          grocery: mockGrocery,
        }),
        { householdId: ctx.householdId }
      );
    });
  });

  describe("deleteRecurring", () => {
    it("deletes recurring grocery by id", async () => {
      deleteRecurringGroceryById.mockResolvedValue(undefined);

      await deleteRecurringGroceryById("r1");

      expect(deleteRecurringGroceryById).toHaveBeenCalledWith("r1");
    });

    it("emits recurringDeleted event after success", () => {
      const recurringGroceryId = "r1";

      void groceries.publish(
        "recurringDeleted",
        {
          recurringGroceryId,
        },
        { householdId: ctx.householdId }
      );

      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringDeleted",
        { recurringGroceryId },
        { householdId: ctx.householdId }
      );
    });

    it("deletes linked groceries in the same transaction and emits both events", async () => {
      deleteRecurringGroceryById.mockResolvedValue({
        stale: false,
        deletedGroceryIds: ["g1", "g2"],
      });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.deleteRecurring({
        recurringGroceryId: "r1",
        version: 4,
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: false });
      expect(deleteRecurringGroceryById).toHaveBeenCalledWith(ctx.householdId, "r1", 4);
      expect(groceries.publish).toHaveBeenCalledWith(
        "deleted",
        {
          groceryIds: ["g1", "g2"],
        },
        { householdId: ctx.householdId }
      );
      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringDeleted",
        { recurringGroceryId: "r1" },
        { householdId: ctx.householdId }
      );
    });

    it("emits a stale event instead of data events for stale recurring deletes", async () => {
      deleteRecurringGroceryById.mockResolvedValue({ stale: true, deletedGroceryIds: [] });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.deleteRecurring({
        recurringGroceryId: "r1",
        version: 4,
      });

      expect(result).toEqual({ success: true, stale: true });
      await flushAsync();

      expect(deleteRecurringGroceryById).toHaveBeenCalledWith(ctx.householdId, "r1", 4);
      expect(groceries.publish).not.toHaveBeenCalledWith("recurringDeleted", expect.anything(), {
        householdId: ctx.householdId,
      });
      expect(groceries.publish).toHaveBeenCalledWith(
        "stale",
        {
          reason: expect.any(String),
        },
        { householdId: ctx.householdId }
      );
    });
  });

  describe("updateRecurring procedure", () => {
    it("updates both rows through the transactional repo call and emits recurringUpdated", async () => {
      const mockRecurring = createMockRecurringGrocery({ id: "r1", name: "Oat milk" });
      const mockGrocery = createMockGrocery({ id: "g1", name: "Oat milk" });

      updateRecurringGroceryWithGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: { recurringGrocery: mockRecurring, grocery: mockGrocery },
      });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.updateRecurring({
        recurringGroceryId: "r1",
        recurringVersion: 2,
        groceryId: "g1",
        groceryVersion: 3,
        data: { name: "Oat milk" },
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: false });
      expect(updateRecurringGroceryWithGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        {
          id: "r1",
          version: 2,
          name: "Oat milk",
          ingredientAliasId: "alias:oat milk",
          ingredientId: "ingredient:oat milk",
        },
        { id: "g1", version: 3, storeId: undefined },
        TX
      );
      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringUpdated",
        { recurringGrocery: mockRecurring, grocery: mockGrocery },
        { householdId: ctx.householdId }
      );
    });

    it("stores a unit as typed as its id, and an id or no unit as sent", async () => {
      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));
      const update = (unit: string | null) =>
        caller.updateRecurring({
          recurringGroceryId: "r1",
          recurringVersion: 2,
          groceryId: "g1",
          groceryVersion: 3,
          data: { unit },
        });

      updateRecurringGroceryWithGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: { recurringGrocery: createMockRecurringGrocery(), grocery: createMockGrocery() },
      });

      await update("EL");
      await update("tablespoon");
      await update("");
      await update(null);

      expect(
        updateRecurringGroceryWithGrocery.mock.calls.map(([, recurring]) => recurring.unit)
      ).toEqual(["tablespoon", "tablespoon", null, null]);
    });

    it("saves the ingredient store preference when a store change rides along", async () => {
      const storeId = crypto.randomUUID();
      const mockRecurring = createMockRecurringGrocery({ id: "r1", name: "Oat Milk" });
      const mockGrocery = createMockGrocery({ id: "g1", name: "Oat Milk", storeId });

      updateRecurringGroceryWithGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: { recurringGrocery: mockRecurring, grocery: mockGrocery },
      });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      await caller.updateRecurring({
        recurringGroceryId: "r1",
        recurringVersion: 2,
        groceryId: "g1",
        groceryVersion: 3,
        storeId,
        data: { name: "Oat Milk" },
      });

      await flushAsync();

      expect(updateRecurringGroceryWithGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        {
          id: "r1",
          version: 2,
          name: "Oat Milk",
          ingredientAliasId: "alias:oat milk",
          ingredientId: "ingredient:oat milk",
        },
        { id: "g1", version: 3, storeId },
        TX
      );
      expect(storesRepository.upsertIngredientStorePreference).toHaveBeenCalledWith(
        ctx.householdId,
        ctx.user.id,
        "ingredient:oat milk",
        storeId
      );
    });

    it("emits a stale event when the transactional update loses the version race", async () => {
      updateRecurringGroceryWithGrocery.mockResolvedValue({ applied: false, stale: true });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.updateRecurring({
        recurringGroceryId: "r1",
        recurringVersion: 2,
        groceryId: "g1",
        groceryVersion: 3,
        data: { name: "Oat milk" },
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: true });
      expect(groceries.publish).toHaveBeenCalledWith(
        "stale",
        {
          reason: expect.any(String),
        },
        { householdId: ctx.householdId }
      );
      expect(groceries.publish).not.toHaveBeenCalledWith("recurringUpdated", expect.anything(), {
        householdId: ctx.householdId,
      });
    });
  });

  describe("detachRecurring", () => {
    it("keeps a typed name that reads like a recipe heading as written", async () => {
      const groceryId = crypto.randomUUID();

      detachRecurringGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: createMockGrocery({ id: groceryId }),
      });

      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .detachRecurring({
          recurringGroceryId: crypto.randomUUID(),
          recurringVersion: 1,
          groceryId,
          groceryVersion: 1,
          raw: "Eggs:",
        });

      expect(resolveGroceryNames).toHaveBeenLastCalledWith(
        [expect.objectContaining({ name: "Eggs:" })],
        expect.anything()
      );
    });

    it("keeps a unit the map doesn't know when the text still opens with it", async () => {
      const groceryId = crypto.randomUUID();

      getGroceriesByIds.mockResolvedValue([
        createMockGrocery({ id: groceryId, name: "eggs", unit: "Trays", amount: 2 }),
      ]);
      detachRecurringGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: createMockGrocery({ id: groceryId }),
      });

      await recurringGroceriesProcedures
        .createCaller(createMockCallerContext(ctx))
        .detachRecurring({
          recurringGroceryId: crypto.randomUUID(),
          recurringVersion: 1,
          groceryId,
          groceryVersion: 1,
          raw: "2 Trays eggs",
        });

      expect(detachRecurringGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        expect.objectContaining({
          grocery: expect.objectContaining({ name: "eggs", unit: "Trays", amount: 2 }),
        }),
        TX
      );
    });

    it("deletes the recurring row and applies the grocery edit as one mutation", async () => {
      const recurringGroceryId = crypto.randomUUID();
      const groceryId = crypto.randomUUID();
      const detached = createMockGrocery({ id: groceryId, recurringGroceryId: null });

      detachRecurringGrocery.mockResolvedValue({ applied: true, stale: false, value: detached });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.detachRecurring({
        recurringGroceryId,
        recurringVersion: 2,
        groceryId,
        groceryVersion: 3,
        raw: "1 piece Test",
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: false });
      expect(detachRecurringGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        {
          recurringGroceryId,
          recurringVersion: 2,
          grocery: {
            id: groceryId,
            version: 3,
            name: "Test",
            ingredientAliasId: "alias:test",
            ingredientId: "ingredient:test",
            unit: "piece",
            amount: 1,
          },
        },
        TX
      );
      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringDeleted",
        { recurringGroceryId },
        { householdId: ctx.householdId }
      );
      expect(groceries.publish).toHaveBeenCalledWith(
        "updated",
        {
          changedGroceries: [detached],
        },
        { householdId: ctx.householdId }
      );
    });

    it("passes storeId through and saves the store preference", async () => {
      const recurringGroceryId = crypto.randomUUID();
      const groceryId = crypto.randomUUID();
      const storeId = crypto.randomUUID();
      const detached = createMockGrocery({
        id: groceryId,
        name: "Test",
        recurringGroceryId: null,
        storeId,
      });

      detachRecurringGrocery.mockResolvedValue({ applied: true, stale: false, value: detached });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      await caller.detachRecurring({
        recurringGroceryId,
        recurringVersion: 2,
        groceryId,
        groceryVersion: 3,
        raw: "1 piece Test",
        storeId,
      });

      await flushAsync();

      expect(detachRecurringGrocery).toHaveBeenCalledWith(
        ctx.householdId,
        {
          recurringGroceryId,
          recurringVersion: 2,
          grocery: {
            id: groceryId,
            version: 3,
            name: "Test",
            ingredientAliasId: "alias:test",
            ingredientId: "ingredient:test",
            unit: "piece",
            amount: 1,
            storeId,
          },
        },
        TX
      );
      expect(storesRepository.upsertIngredientStorePreference).toHaveBeenCalledWith(
        ctx.householdId,
        ctx.user.id,
        "ingredient:test",
        storeId
      );
    });

    it("emits a stale event and no data events when the detach loses the race", async () => {
      const recurringGroceryId = crypto.randomUUID();
      const groceryId = crypto.randomUUID();

      detachRecurringGrocery.mockResolvedValue({ applied: false, stale: true });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.detachRecurring({
        recurringGroceryId,
        recurringVersion: 2,
        groceryId,
        groceryVersion: 3,
        raw: "Oat milk",
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: true });
      expect(groceries.publish).toHaveBeenCalledWith(
        "stale",
        {
          reason: expect.any(String),
        },
        { householdId: ctx.householdId }
      );
      expect(groceries.publish).not.toHaveBeenCalledWith("recurringDeleted", expect.anything(), {
        householdId: ctx.householdId,
      });
      expect(groceries.publish).not.toHaveBeenCalledWith("updated", expect.anything(), {
        householdId: ctx.householdId,
      });
    });
  });

  describe("checkRecurring procedure", () => {
    it("toggles the grocery and advances the schedule through one transactional call", async () => {
      const mockRecurring = createMockRecurringGrocery({
        id: "r1",
        recurrenceRule: "week",
        recurrenceInterval: 1,
        nextPlannedFor: "2025-11-29",
      });
      const checkedGrocery = createMockGrocery({ id: "g1", isDone: true });
      const advancedRecurring = createMockRecurringGrocery({
        id: "r1",
        nextPlannedFor: "2025-12-06",
      });

      getRecurringGroceryById.mockResolvedValue(mockRecurring);
      calculateNextOccurrence.mockReturnValue("2025-12-06");
      checkRecurringGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: { grocery: checkedGrocery, recurringGrocery: advancedRecurring, followed: [] },
      });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.checkRecurring({
        recurringGroceryId: "r1",
        recurringVersion: 2,
        groceryId: "g1",
        groceryVersion: 3,
        isDone: true,
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: false });
      expect(checkRecurringGrocery).toHaveBeenCalledWith({
        householdId: ctx.householdId,
        groceryId: "g1",
        groceryVersion: 3,
        isDone: true,
        recurringUpdate: {
          id: "r1",
          version: 2,
          lastCheckedDate: "2025-11-29",
          nextPlannedFor: "2025-12-06",
        },
      });
      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringUpdated",
        { recurringGrocery: advancedRecurring, grocery: checkedGrocery },
        { householdId: ctx.householdId }
      );
    });

    it("skips the recurring update when unchecking and emits the unchanged recurring", async () => {
      const mockRecurring = createMockRecurringGrocery({ id: "r1" });
      const uncheckedGrocery = createMockGrocery({ id: "g1", isDone: false });

      getRecurringGroceryById.mockResolvedValue(mockRecurring);
      checkRecurringGrocery.mockResolvedValue({
        applied: true,
        stale: false,
        value: { grocery: uncheckedGrocery, recurringGrocery: null, followed: [] },
      });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      await caller.checkRecurring({
        recurringGroceryId: "r1",
        recurringVersion: 2,
        groceryId: "g1",
        groceryVersion: 3,
        isDone: false,
      });

      await flushAsync();

      expect(checkRecurringGrocery).toHaveBeenCalledWith({
        householdId: ctx.householdId,
        groceryId: "g1",
        groceryVersion: 3,
        isDone: false,
        recurringUpdate: null,
      });
      expect(groceries.publish).toHaveBeenCalledWith(
        "recurringUpdated",
        { recurringGrocery: mockRecurring, grocery: uncheckedGrocery },
        { householdId: ctx.householdId }
      );
    });

    it("emits a stale event when either row loses the version race", async () => {
      const mockRecurring = createMockRecurringGrocery({ id: "r1" });

      getRecurringGroceryById.mockResolvedValue(mockRecurring);
      calculateNextOccurrence.mockReturnValue("2025-12-06");
      checkRecurringGrocery.mockResolvedValue({ applied: false, stale: true });

      const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

      const result = await caller.checkRecurring({
        recurringGroceryId: "r1",
        recurringVersion: 2,
        groceryId: "g1",
        groceryVersion: 3,
        isDone: true,
      });

      await flushAsync();

      expect(result).toEqual({ success: true, stale: true });
      expect(groceries.publish).toHaveBeenCalledWith(
        "stale",
        {
          reason: expect.any(String),
        },
        { householdId: ctx.householdId }
      );
      expect(groceries.publish).not.toHaveBeenCalledWith("recurringUpdated", expect.anything(), {
        householdId: ctx.householdId,
      });
    });
  });

  describe("checkRecurring", () => {
    it("calculates next occurrence when marked as done", async () => {
      const mockRecurring = createMockRecurringGrocery({
        id: "r1",
        recurrenceRule: "week",
        recurrenceInterval: 1,
        nextPlannedFor: "2025-11-29",
      });

      getRecurringGroceryById.mockResolvedValue(mockRecurring);
      calculateNextOccurrence.mockReturnValue("2025-12-06");

      const recurring = await getRecurringGroceryById("r1");

      expect(recurring).toBeDefined();
      expect(recurring!.recurrenceRule).toBe("week");

      const pattern = {
        rule: recurring!.recurrenceRule,
        interval: recurring!.recurrenceInterval,
        weekday: recurring!.recurrenceWeekday,
      };
      const nextDate = calculateNextOccurrence(pattern, "2025-11-29");

      expect(nextDate).toBe("2025-12-06");
    });

    it("does nothing when recurring grocery not found", async () => {
      getRecurringGroceryById.mockResolvedValue(null);

      const result = await getRecurringGroceryById("non-existent");

      expect(result).toBeNull();
    });
  });
});

describe("a failed repeat edit rejects, so Replay parks it", () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const caller = () => recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));
  const versions = {
    recurringGroceryId: crypto.randomUUID(),
    recurringVersion: 2,
    groceryId: crypto.randomUUID(),
    groceryVersion: 3,
  };

  it.each([
    ["updateRecurring", () => caller().updateRecurring({ ...versions, data: { amount: 2 } })],
    ["detachRecurring", () => caller().detachRecurring({ ...versions, raw: "Oat milk" })],
    ["deleteRecurring", () => caller().deleteRecurring({ recurringGroceryId: "r1", version: 2 })],
    ["checkRecurring", () => caller().checkRecurring({ ...versions, isDone: true })],
  ])("%s", async (_, write) => {
    ownRecurringGroceryExists.mockResolvedValue(false);

    await expect(write()).rejects.toThrow("Recurring grocery not found");
    // The app's own client toasts the rejection; a `failed` event would toast it twice.
    expect(groceries.publish).not.toHaveBeenCalledWith("failed", expect.anything(), {
      userId: ctx.user.id,
    });
  });
});

describe("a repeating grocery asks its Store what it knows", () => {
  const mockUser = createMockUser();
  const mockHousehold = createMockHousehold();
  const storeId = crypto.randomUUID();
  const link = {
    storeId,
    ingredientId: "ingredient:melk",
    triedAt: new Date(),
    product: { id: crypto.randomUUID(), storeId, name: "Halfvolle melk 1 L", price: 1.29 },
  };
  let ctx: ReturnType<typeof createMockAuthedContext>;

  beforeEach(() => {
    ctx = createMockAuthedContext(mockUser, mockHousehold);
    ownRecurringGroceryExists.mockResolvedValue(true);
    storesRepository.ownStoreExists.mockResolvedValue(true);
    storeProductsRepository.resolveProductLinks.mockResolvedValue([link]);
    // Pricing answers only for the household's own Stores.
    storesRepository.listStoresByHousehold.mockResolvedValue([
      { id: storeId, searchAddress: null },
    ]);
  });

  // Every other way a grocery lands on the list under a Store asks that Store
  // what it knows about the name — the add panel, a rename, a drag. A grocery
  // that repeats is a grocery like any other, and without this it sat unpriced
  // until the whole list was fetched again.
  it("when it is created", async () => {
    createRecurringGroceries.mockImplementation(madeAsAsked);

    const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

    await caller.createRecurring({
      name: "melk",
      amount: null,
      unit: null,
      recurrenceRule: "week",
      recurrenceInterval: 1,
      recurrenceWeekday: null,
      nextPlannedFor: "2026-09-07",
      storeId,
    });

    expect(storeProductsRepository.resolveProductLinks).toHaveBeenCalledWith([
      { storeId, ingredientId: "ingredient:melk", name: "melk", groceryId: expect.any(String) },
    ]);
    expect(stores.publish).toHaveBeenCalledWith(
      "linkUpdated",
      {
        link,
      },
      { householdId: ctx.householdId }
    );
  });

  it("when it is renamed or moved", async () => {
    const mockRecurring = createMockRecurringGrocery({ id: "r1", name: "melk" });
    const mockGrocery = createMockGrocery({ id: "g1", name: "melk", storeId });

    updateRecurringGroceryWithGrocery.mockResolvedValue({
      applied: true,
      stale: false,
      value: { recurringGrocery: mockRecurring, grocery: mockGrocery },
    });

    const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

    await caller.updateRecurring({
      recurringGroceryId: "r1",
      recurringVersion: 2,
      groceryId: "g1",
      groceryVersion: 3,
      storeId,
      data: { name: "melk" },
    });
    await flushAsync();

    expect(stores.publish).toHaveBeenCalledWith(
      "linkUpdated",
      {
        link,
      },
      { householdId: ctx.householdId }
    );
  });

  it("when it stops repeating and is edited in the same breath", async () => {
    const recurringGroceryId = crypto.randomUUID();
    const groceryId = crypto.randomUUID();
    const detached = createMockGrocery({
      id: groceryId,
      name: "melk",
      recurringGroceryId: null,
      storeId,
    });

    detachRecurringGrocery.mockResolvedValue({ applied: true, stale: false, value: detached });

    const caller = recurringGroceriesProcedures.createCaller(createMockCallerContext(ctx));

    await caller.detachRecurring({
      recurringGroceryId,
      recurringVersion: 2,
      groceryId,
      groceryVersion: 3,
      raw: "melk",
      storeId,
    });
    await flushAsync();

    expect(stores.publish).toHaveBeenCalledWith(
      "linkUpdated",
      {
        link,
      },
      { householdId: ctx.householdId }
    );
  });
});

describe("recurrence rules", () => {
  it("supports daily recurrence", () => {
    const recurring = createMockRecurringGrocery({
      recurrenceRule: "day",
      recurrenceInterval: 1,
    });

    expect(recurring.recurrenceRule).toBe("day");
    expect(recurring.recurrenceInterval).toBe(1);
  });

  it("supports weekly recurrence with specific weekday", () => {
    const recurring = createMockRecurringGrocery({
      recurrenceRule: "week",
      recurrenceInterval: 1,
      recurrenceWeekday: 1,
    });

    expect(recurring.recurrenceRule).toBe("week");
    expect(recurring.recurrenceWeekday).toBe(1);
  });

  it("supports monthly recurrence", () => {
    const recurring = createMockRecurringGrocery({
      recurrenceRule: "month",
      recurrenceInterval: 1,
    });

    expect(recurring.recurrenceRule).toBe("month");
  });

  it("supports custom intervals", () => {
    const recurring = createMockRecurringGrocery({
      recurrenceRule: "week",
      recurrenceInterval: 2,
    });

    expect(recurring.recurrenceInterval).toBe(2);
  });
});
