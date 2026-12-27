// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { plannedItemsProcedures } from "@norish/trpc/routers/calendar/planned-items";
import { createCalendarItem } from "@norish/trpc/routers/calendar/planned-items-helpers";

import {
  getHouseholdsSharingWith,
  resetHouseholdSharesMocks,
  sharedTo,
  sharingWith,
} from "../mocks/household-shares";
import {
  createPlannedItem,
  createPlannedItemFrom,
  getPlannedItemWithRecipeById,
  listPlannedItemsByHouseholdAndDateRange,
  listSharedPlanItems,
} from "../mocks/planned-items";
import { calendar } from "../mocks/realtime/calendar";
import { everyRecipeIn } from "../mocks/recipes-repository";
import { createMockAuthedContext, createMockHousehold, createMockUser } from "./test-utils";

vi.mock("@norish/db/repositories/planned-items", () => import("../mocks/planned-items"));
vi.mock("@norish/db/repositories/household-shares", () => import("../mocks/household-shares"));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/db")>()),
  getRecipeHouseholdIds: (await import("../mocks/recipes-repository")).getRecipeHouseholdIds,
}));
vi.mock("@norish/shared-server/realtime/calendar", () => import("../mocks/realtime/calendar"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

// Every recipe a test plans is the household's own, which the policy always lets it view.
beforeEach(() => {
  everyRecipeIn("test-household-id");
  resetHouseholdSharesMocks();
});

function createPlannedItemRow(overrides: Record<string, unknown> = {}) {
  return {
    id: crypto.randomUUID(),
    userId: "test-user-id",
    date: "2026-05-22",
    slot: "Breakfast",
    sortOrder: 0,
    itemType: "recipe",
    recipeId: "11111111-1111-4111-8111-111111111111",
    title: null,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    recipeName: "Omelette",
    recipeImage: "/recipes/omelette.jpg",
    servings: 2,
    recipeServings: 2,
    calories: 320,
    ...overrides,
  };
}

describe("calendar planned items household events", () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const createCaller = () =>
    plannedItemsProcedures.createCaller({
      ...ctx,
      operationId: null,
    } as Parameters<typeof plannedItemsProcedures.createCaller>[0]);

  it("lists planned items for all household users in the requested range", async () => {
    const item = createPlannedItemRow({ userId: "household-member-id" });

    listPlannedItemsByHouseholdAndDateRange.mockResolvedValue([item]);

    const caller = createCaller();
    const result = await caller.listItems({
      startISO: "2026-05-22",
      endISO: "2026-05-22",
    });

    expect(listPlannedItemsByHouseholdAndDateRange).toHaveBeenCalledWith(
      ctx.householdId,
      "2026-05-22",
      "2026-05-22"
    );
    expect(result).toEqual([item]);
  });

  it("emits created planned items to the household with recipe metadata", async () => {
    const item = createPlannedItemRow({ userId: ctx.user.id });

    createPlannedItem.mockResolvedValue(item);
    getPlannedItemWithRecipeById.mockResolvedValue(item);

    const caller = createCaller();
    const result = await caller.createItem({
      date: "2026-05-22",
      slot: "Breakfast",
      itemType: "recipe",
      recipeId: "11111111-1111-4111-8111-111111111111",
    });

    // The actor gets the item back beside its id, the same payload the
    // household hears, so its own caches converge without the echo.
    expect(result).toEqual({
      id: item.id,
      item: expect.objectContaining({
        id: item.id,
        userId: ctx.user.id,
        recipeName: "Omelette",
        recipeImage: "/recipes/omelette.jpg",
      }),
    });
    expect(createPlannedItem).toHaveBeenCalledWith({
      householdId: ctx.householdId,
      userId: ctx.user.id,
      date: "2026-05-22",
      slot: "Breakfast",
      itemType: "recipe",
      recipeId: "11111111-1111-4111-8111-111111111111",
      title: null,
      servings: null,
    });
    expect(calendar.publish).toHaveBeenCalledWith(
      "itemCreated",
      {
        item: expect.objectContaining({
          id: item.id,
          userId: ctx.user.id,
          recipeName: "Omelette",
          recipeImage: "/recipes/omelette.jpg",
          servings: 2,
          calories: 320,
        }),
      },
      { householdId: ctx.householdId }
    );
  });

  it("announces an entry added from a shared planned item once, and never a second add", async () => {
    const item = createPlannedItemRow({ userId: ctx.user.id });
    const sourceId = crypto.randomUUID();
    const input = {
      date: "2026-05-22",
      slot: "Breakfast" as const,
      itemType: "recipe" as const,
      recipeId: "11111111-1111-4111-8111-111111111111",
    };

    getPlannedItemWithRecipeById.mockResolvedValue(item);
    createPlannedItemFrom.mockResolvedValueOnce({ item, created: true });
    createPlannedItemFrom.mockResolvedValueOnce({ item, created: false });
    calendar.publish.mockClear();

    await expect(createCalendarItem(ctx, input, sourceId)).resolves.toMatchObject({ id: item.id });
    const announced = calendar.publish.mock.calls.length;

    await expect(createCalendarItem(ctx, input, sourceId)).resolves.toMatchObject({ id: item.id });

    expect(createPlannedItemFrom).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: ctx.householdId, sourcePlannedItemId: sourceId })
    );
    expect(createPlannedItem).not.toHaveBeenCalled();
    // The source's id never leaves the server; the read answers the household it joins.
    for (const [, payload] of calendar.publish.mock.calls) {
      expect((payload as { item?: object }).item).not.toHaveProperty("sourcePlannedItemId");
    }
    expect(calendar.publish).toHaveBeenCalledTimes(announced);
    expect(calendar.publish).toHaveBeenCalledWith(
      "itemCreated",
      { item: expect.objectContaining({ id: item.id }) },
      { householdId: ctx.householdId }
    );
  });

  describe("a plan shared with the household", () => {
    const SMITHS = "22222222-2222-4222-8222-222222222222";
    const OTHERS = "33333333-3333-4333-8333-333333333333";
    const range = { startISO: "2026-05-22", endISO: "2026-05-28" };
    const own = createPlannedItemRow({ householdId: "test-household-id" });
    const theirs = createPlannedItemRow({ householdId: SMITHS, userId: null, servings: null });

    beforeEach(() => {
      sharingWith.push({ id: SMITHS, name: "The Smiths", expiresAt: null });
      listPlannedItemsByHouseholdAndDateRange.mockReset().mockResolvedValue([own]);
      listSharedPlanItems
        .mockReset()
        .mockImplementation(async (_reader: string, ids: string[]) =>
          ids.length > 0 ? [theirs] : []
        );
    });

    it("reads the household's own plan alone, without asking for shares, by default", async () => {
      await expect(createCaller().listItems(range)).resolves.toEqual([own]);
      expect(getHouseholdsSharingWith).not.toHaveBeenCalled();
      expect(listSharedPlanItems).toHaveBeenCalledWith(
        ctx.householdId,
        [],
        range.startISO,
        range.endISO,
        true
      );
    });

    it("layers every sharing household's plan into the own one for both plans", async () => {
      await expect(createCaller().listItems({ ...range, plan: "all" })).resolves.toEqual([
        own,
        theirs,
      ]);
      expect(getHouseholdsSharingWith).toHaveBeenCalledTimes(1);
      expect(getHouseholdsSharingWith).toHaveBeenCalledWith(ctx.householdId, "mealPlan");
      expect(listSharedPlanItems).toHaveBeenCalledWith(
        ctx.householdId,
        [SMITHS],
        range.startISO,
        range.endISO,
        true
      );
    });

    it("reads one sharing household's plan alone, and nothing of one not sharing now", async () => {
      await expect(
        createCaller().listItems({ ...range, plan: { householdId: SMITHS } })
      ).resolves.toEqual([theirs]);
      expect(listPlannedItemsByHouseholdAndDateRange).not.toHaveBeenCalled();

      listSharedPlanItems.mockClear();
      await createCaller().listItems({ ...range, plan: { householdId: OTHERS } });
      expect(listSharedPlanItems).toHaveBeenCalledWith(
        ctx.householdId,
        [],
        range.startISO,
        range.endISO,
        false
      );
    });

    it("tells the households its plan is shared with only that it changed", async () => {
      const item = createPlannedItemRow({ userId: ctx.user.id });

      sharedTo.push(SMITHS);
      createPlannedItem.mockResolvedValue(item);
      getPlannedItemWithRecipeById.mockResolvedValue(item);
      calendar.publish.mockClear();

      await createCaller().createItem({
        date: "2026-05-22",
        slot: "Breakfast",
        itemType: "note",
        title: "Soup",
      });

      expect(calendar.publish).toHaveBeenCalledWith(
        "sharedPlanChanged",
        { householdId: ctx.householdId },
        { householdId: SMITHS }
      );
      expect(
        calendar.publish.mock.calls.filter(([, , target]) => {
          const { householdId } = (target ?? {}) as { householdId?: string };

          return householdId === SMITHS;
        })
      ).toHaveLength(1);
    });
  });
});
