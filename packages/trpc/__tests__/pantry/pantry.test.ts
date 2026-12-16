// @vitest-environment node
/**
 * The Pantry's procedures. The repository and the resolver are mocked; what is pinned here is
 * who may add and remove, when nothing is written, and what the household
 * hears about it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PANTRY_SAVE_ENTRIES_MAX } from "@norish/shared/lib/pantry";
import { dateInTimeZone } from "@norish/shared/lib/reader-today";

import { pantryProcedures } from "../../src/routers/pantry/pantry";
import {
  createMockAuthedContext,
  createMockCallerContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { pantry } from "../mocks/realtime/pantry";

const { addToPantry, addPickedToPantry } = vi.hoisted(() => ({
  addToPantry: vi.fn(),
  addPickedToPantry: vi.fn(),
}));
const pantryRepository = vi.hoisted(() => ({
  savePantryFood: vi.fn(),
  removePantryFood: vi.fn(),
  listPantryIngredientsByHousehold: vi.fn(),
  listPantrySuggestions: vi.fn(),
}));

vi.mock("@norish/db/repositories/pantry", () => pantryRepository);
// Resolving the typed name is the resolver's; what is pinned here is the procedure.
vi.mock("@norish/shared-server/ingredients/pantry", () => ({ addToPantry, addPickedToPantry }));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/pantry", () => import("../mocks/realtime/pantry"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const OLIVE = "11111111-1111-4111-8111-111111111111";
const EXISTING = "22222222-2222-4222-8222-222222222222";
const ONION = "33333333-3333-4333-8333-333333333333";
const NO_STOCK = { amount: null, unit: null, expiryDate: null };

describe("the Pantry", () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const caller = pantryProcedures.createCaller(createMockCallerContext(ctx));

  beforeEach(() => {
    addToPantry.mockImplementation(async (id: string, input: { userId: string; name: string }) => [
      {
        item: {
          id,
          userId: input.userId,
          name: input.name.trim(),
          version: 1,
        },
        created: true,
        removedIds: [],
      },
    ]);
    pantryRepository.removePantryFood.mockResolvedValue([OLIVE]);
  });

  it("reads the whole household's Pantry", async () => {
    pantryRepository.listPantryIngredientsByHousehold.mockResolvedValue([{ id: OLIVE }]);

    await expect(caller.entries()).resolves.toEqual([{ id: OLIVE }]);
    expect(pantryRepository.listPantryIngredientsByHousehold).toHaveBeenCalledWith(ctx.householdId);
  });

  it("adds a name under the client's id and tells the household", async () => {
    await expect(caller.add({ id: OLIVE, name: "Olive Oil" })).resolves.toBe(OLIVE);

    expect(addToPantry).toHaveBeenCalledWith(OLIVE, {
      userId: ctx.user.id,
      householdId: ctx.householdId,
      name: "Olive Oil",
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      stock: NO_STOCK,
    });
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: OLIVE, name: "Olive Oil" }), removedIds: [] },
      { householdId: ctx.householdId }
    );
  });

  it("answers an add with every entry of it as stored, announced or not", async () => {
    const salt = { id: EXISTING, name: "zout", userId: "housemate", amount: 5, version: 4 };
    const pepper = { id: ONION, name: "peper", version: 1 };

    addToPantry.mockResolvedValue([
      { item: salt, created: false, removedIds: [] },
      { item: pepper, created: true, removedIds: [] },
    ]);

    await expect(caller.addFood({ id: OLIVE, name: "zout en peper" })).resolves.toEqual({
      entries: [salt, pepper],
      removedIds: [],
    });
  });

  it("separates foods at commas only where the client asks for it", async () => {
    await caller.add({ id: OLIVE, name: "onions, diced" });
    await caller.add({ id: OLIVE, name: "bread, milk", splitCommas: true });
    await caller.addFood({ id: OLIVE, name: "fish and chips", oneFood: true });

    expect(addToPantry.mock.calls.map(([, input]) => input)).toMatchObject([
      { name: "onions, diced", splitCommas: undefined, oneFood: undefined },
      { name: "bread, milk", splitCommas: true },
      { name: "fish and chips", oneFood: true },
    ]);
  });

  it("mints an id when the client sent none", async () => {
    const id = await caller.add({ name: "Salt" });

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(addToPantry).toHaveBeenCalledWith(id, expect.anything());
  });

  it("answers with the item the household already has, announcing nothing", async () => {
    addToPantry.mockResolvedValue([{ item: { id: EXISTING }, created: false, removedIds: [] }]);

    await expect(caller.add({ id: OLIVE, name: " olive  OIL! " })).resolves.toBe(EXISTING);
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("tells the household of each food a typed name put in, answering with the first", async () => {
    addToPantry.mockResolvedValue([
      { item: { id: EXISTING, name: "zout" }, created: false, removedIds: [] },
      { item: { id: ONION, name: "peper" }, created: true, removedIds: [] },
    ]);

    await expect(caller.add({ id: OLIVE, name: "zout en peper" })).resolves.toBe(EXISTING);
    expect(pantry.publish).toHaveBeenCalledTimes(1);
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: ONION, name: "peper" }), removedIds: [] },
      { householdId: ctx.householdId }
    );
  });

  it("adds a picked food as picked, never resolving a name, and tells the household", async () => {
    addPickedToPantry.mockResolvedValue([
      { item: { id: OLIVE, ingredientId: ONION, name: "onion" }, created: true, removedIds: [] },
    ]);

    await expect(caller.add({ id: OLIVE, ingredientId: ONION })).resolves.toBe(OLIVE);

    expect(addToPantry).not.toHaveBeenCalled();
    expect(addPickedToPantry).toHaveBeenCalledWith(OLIVE, {
      userId: ctx.user.id,
      householdId: ctx.householdId,
      ingredientId: ONION,
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      stock: NO_STOCK,
    });
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: OLIVE, ingredientId: ONION }), removedIds: [] },
      { householdId: ctx.householdId }
    );
  });

  it("answers a picked food the household already keeps with its id, announcing nothing", async () => {
    addPickedToPantry.mockResolvedValue([
      { item: { id: EXISTING }, created: false, removedIds: [] },
    ]);

    await expect(caller.add({ id: OLIVE, ingredientId: ONION })).resolves.toBe(EXISTING);
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("refuses a picked food that is gone", async () => {
    addPickedToPantry.mockResolvedValue([]);

    await expect(caller.add({ id: OLIVE, ingredientId: ONION })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("asks for the foods the household's own recipes use", async () => {
    pantryRepository.listPantrySuggestions.mockResolvedValue([{ ingredientId: ONION }]);

    await expect(caller.suggestions()).resolves.toEqual([{ ingredientId: ONION }]);
    expect(pantryRepository.listPantrySuggestions).toHaveBeenCalledWith(ctx.householdId);
  });

  it("refuses a typed name that names no food", async () => {
    addToPantry.mockResolvedValue([]);

    await expect(caller.add({ id: OLIVE, name: "200g" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("refuses a name that folds to nothing", async () => {
    await expect(caller.add({ name: "!?" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(addToPantry).not.toHaveBeenCalled();
  });

  it("passes the reader's date from their time zone when adding to the Pantry", async () => {
    vi.useFakeTimers();
    try {
      const now = new Date("2026-10-16T22:30:00Z");

      vi.setSystemTime(now);
      const zonedCaller = pantryProcedures.createCaller({
        ...createMockCallerContext(ctx),
        readerTimeZone: "Europe/Amsterdam",
      });

      await zonedCaller.add({ id: OLIVE, name: "Olive Oil" });
      expect(addToPantry).toHaveBeenCalledWith(OLIVE, {
        userId: ctx.user.id,
        householdId: ctx.householdId,
        name: "Olive Oil",
        today: dateInTimeZone(now, "Europe/Amsterdam"),
        stock: NO_STOCK,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the amount, unit and date of an add, and answers and announces the entry it folded into", async () => {
    const item = { id: EXISTING, amount: 3, version: 2 };

    addPickedToPantry.mockResolvedValue([{ item, created: false, updated: true, removedIds: [] }]);

    await expect(
      caller.add({
        id: OLIVE,
        ingredientId: ONION,
        amount: 1,
        unit: "L",
        expiryDate: "2026-12-18",
      })
    ).resolves.toBe(EXISTING);
    expect(addPickedToPantry).toHaveBeenCalledWith(
      OLIVE,
      expect.objectContaining({ stock: { amount: 1, unit: "L", expiryDate: "2026-12-18" } })
    );
    expect(pantry.publish).toHaveBeenCalledTimes(1);
    expect(pantry.publish).toHaveBeenCalledWith(
      "updated",
      { item, removedIds: [] },
      { householdId: ctx.householdId }
    );
  });

  it("answers and announces a restock with the run-out entry it took the place of, as one", async () => {
    const item = { id: OLIVE, amount: 3, version: 1 };

    addPickedToPantry.mockResolvedValue([{ item, created: true, removedIds: [EXISTING] }]);

    await expect(caller.addFood({ id: OLIVE, ingredientId: ONION, amount: 3 })).resolves.toEqual({
      entries: [item],
      removedIds: [EXISTING],
    });
    expect(pantry.publish.mock.calls.map(([event, payload]) => [event, payload])).toEqual([
      ["added", { item, removedIds: [EXISTING] }],
    ]);
  });

  it.each([
    ["no amount at all", { amount: 0 }],
    ["more than the column holds", { amount: 10_000_000 }],
    ["a date that does not exist", { expiryDate: "2026-02-30" }],
  ])("refuses an add with %s", async (_, fields) => {
    await expect(caller.add({ id: OLIVE, name: "Milk", ...fields })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(addToPantry).not.toHaveBeenCalled();
  });

  describe("saveFood", () => {
    const used = { id: OLIVE, version: 3, used: true };
    const answer = (value: { updated?: object[]; added?: object[]; removedIds?: string[] }) =>
      pantryRepository.savePantryFood.mockResolvedValue({
        applied: true,
        stale: false,
        value: { updated: [], added: [], removedIds: [], ...value },
      });

    it("saves the food's changes as one, its units as they are stored", async () => {
      answer({});
      await caller.saveFood({
        id: OLIVE,
        entries: [{ ...used, edit: { amount: 2, unit: " " } }],
        restock: { id: ONION, ...NO_STOCK, unit: "" },
        remove: true,
      });

      expect(pantryRepository.savePantryFood.mock.calls).toEqual([
        [
          {
            id: OLIVE,
            entries: [{ ...used, edit: { amount: 2, unit: null } }],
            restock: { id: ONION, ...NO_STOCK },
            remove: true,
          },
          {
            userId: ctx.user.id,
            householdId: ctx.householdId,
            today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          },
        ],
      ]);
    });

    it("announces every entry the save changed, added and removed", async () => {
      const item = { id: OLIVE, version: 4 };
      const restocked = { id: ONION, version: 1 };

      answer({ updated: [item], added: [restocked], removedIds: [EXISTING] });
      await expect(caller.saveFood({ id: OLIVE, entries: [used] })).resolves.toEqual({
        success: true,
        stale: false,
        removedIds: [EXISTING],
      });
      const { householdId } = ctx;

      expect(pantry.publish.mock.calls).toEqual([
        ["updated", { item, removedIds: [EXISTING] }, { householdId }],
        ["added", { item: restocked, removedIds: [EXISTING] }, { householdId }],
      ]);
    });

    it("announces what is gone by itself where it changed no other entry", async () => {
      answer({ removedIds: [OLIVE, EXISTING] });
      await caller.saveFood({ id: OLIVE, entries: [used] });
      expect(pantry.publish.mock.calls.map(([event, payload]) => [event, payload])).toEqual([
        ["removed", { itemId: OLIVE }],
        ["removed", { itemId: EXISTING }],
      ]);
    });

    it("announces nothing for a save that changed nothing", async () => {
      answer({});
      await caller.saveFood({ id: OLIVE, entries: [used] });
      expect(pantry.publish).not.toHaveBeenCalled();
    });

    it("answers stale where an entry moved on, announcing nothing", async () => {
      pantryRepository.savePantryFood.mockResolvedValue({ applied: false, stale: true });

      await expect(caller.saveFood({ id: OLIVE, entries: [used] })).resolves.toEqual({
        success: true,
        stale: true,
        removedIds: [],
      });
      expect(pantry.publish).not.toHaveBeenCalled();
    });

    const entriesOf = (length: number) =>
      Array.from({ length }, () => ({ ...used, id: crypto.randomUUID() }));

    it("takes a removal of as many entries as a save may name", async () => {
      pantryRepository.savePantryFood.mockResolvedValue({ applied: false, stale: true });
      const entries = entriesOf(PANTRY_SAVE_ENTRIES_MAX);

      await caller.saveFood({ id: OLIVE, entries, remove: true });
      expect(pantryRepository.savePantryFood).toHaveBeenCalledWith(
        expect.objectContaining({ entries }),
        expect.anything()
      );
    });

    it.each([
      ["names an entry twice", { entries: [used, used] }],
      ["names more entries than a food has", { entries: entriesOf(PANTRY_SAVE_ENTRIES_MAX + 1) }],
      ["edits to no amount at all", { entries: [{ id: OLIVE, version: 1, edit: { amount: 0 } }] }],
      ["restocks under no id of its own", { entries: [], restock: { id: "1", ...NO_STOCK } }],
    ])("refuses a save that %s", async (_, save) => {
      await expect(caller.saveFood({ id: OLIVE, ...save })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(pantryRepository.savePantryFood).not.toHaveBeenCalled();
    });
  });

  it("announces every entry of a removed food", async () => {
    pantryRepository.removePantryFood.mockResolvedValue([OLIVE, EXISTING]);

    await caller.remove({ id: OLIVE });
    expect(pantry.publish.mock.calls.map(([event, payload]) => [event, payload])).toEqual([
      ["removed", { itemId: OLIVE }],
      ["removed", { itemId: EXISTING }],
    ]);
  });

  it("removes a food by one entry's id alone, announcing nothing for one already gone", async () => {
    const answer = { success: true, stale: false };

    await expect(caller.remove({ id: OLIVE })).resolves.toEqual(answer);
    expect(pantryRepository.removePantryFood).toHaveBeenCalledWith(OLIVE, ctx.householdId);
    expect(pantry.publish).toHaveBeenCalledTimes(1);

    pantryRepository.removePantryFood.mockResolvedValue([]);
    await expect(caller.remove({ id: OLIVE })).resolves.toEqual(answer);
    expect(pantry.publish).toHaveBeenCalledTimes(1);
  });
});
