// @vitest-environment node
/**
 * The Pantry's procedures. The repository and the resolver are mocked; what is pinned here is
 * who may add and remove, when nothing is written, and what the household
 * hears about it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  editPantryIngredient: vi.fn(),
  useUpPantryIngredient: vi.fn(),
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
const gone = (...ids: string[]) => ({ applied: true, stale: false, value: ids });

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
      },
    ]);
    pantryRepository.removePantryFood.mockResolvedValue(gone(OLIVE));
  });

  it("reads the whole household's Pantry", async () => {
    pantryRepository.listPantryIngredientsByHousehold.mockResolvedValue([{ id: OLIVE }]);

    await expect(caller.list()).resolves.toEqual([{ id: OLIVE }]);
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
      { item: expect.objectContaining({ id: OLIVE, name: "Olive Oil" }) },
      { householdId: ctx.householdId }
    );
  });

  it("separates foods at commas only where the client asks for it", async () => {
    await caller.add({ id: OLIVE, name: "onions, diced" });
    await caller.add({ id: OLIVE, name: "bread, milk", splitCommas: true });

    expect(addToPantry.mock.calls.map(([, input]) => input)).toMatchObject([
      { name: "onions, diced", splitCommas: undefined },
      { name: "bread, milk", splitCommas: true },
    ]);
  });

  it("mints an id when the client sent none", async () => {
    const id = await caller.add({ name: "Salt" });

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(addToPantry).toHaveBeenCalledWith(id, expect.anything());
  });

  it("answers with the item the household already has, announcing nothing", async () => {
    addToPantry.mockResolvedValue([{ item: { id: EXISTING }, created: false }]);

    await expect(caller.add({ id: OLIVE, name: " olive  OIL! " })).resolves.toBe(EXISTING);
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("tells the household of each food a typed name put in, answering with the first", async () => {
    addToPantry.mockResolvedValue([
      { item: { id: EXISTING, name: "zout" }, created: false },
      { item: { id: ONION, name: "peper" }, created: true },
    ]);

    await expect(caller.add({ id: OLIVE, name: "zout en peper" })).resolves.toBe(EXISTING);
    expect(pantry.publish).toHaveBeenCalledTimes(1);
    expect(pantry.publish).toHaveBeenCalledWith(
      "added",
      { item: expect.objectContaining({ id: ONION, name: "peper" }) },
      { householdId: ctx.householdId }
    );
  });

  it("adds a picked food as picked, never resolving a name, and tells the household", async () => {
    addPickedToPantry.mockResolvedValue([
      { item: { id: OLIVE, ingredientId: ONION, name: "onion" }, created: true },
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
      { item: expect.objectContaining({ id: OLIVE, ingredientId: ONION }) },
      { householdId: ctx.householdId }
    );
  });

  it("answers a picked food the household already keeps with its id, announcing nothing", async () => {
    addPickedToPantry.mockResolvedValue([{ item: { id: EXISTING }, created: false }]);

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
      const zonedCaller = pantryProcedures.createCaller(
        createMockCallerContext({ ...ctx, readerTimeZone: "Europe/Amsterdam" })
      );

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

    addPickedToPantry.mockResolvedValue([{ item, created: false, updated: true }]);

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
      { item },
      { householdId: ctx.householdId }
    );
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

  describe("edit", () => {
    const answerEdit = (id: string, version: number, removedId: string | null = null) => {
      const item = { id, version };

      pantryRepository.editPantryIngredient.mockResolvedValue({
        applied: true,
        stale: false,
        value: { item, removedId },
      });

      return item;
    };

    it("changes an entry at the version seen and announces it", async () => {
      const item = answerEdit(OLIVE, 4);

      await expect(
        caller.edit({ id: OLIVE, version: 3, amount: 2, expiryDate: null })
      ).resolves.toEqual({ success: true, stale: false, id: OLIVE });
      expect(pantryRepository.editPantryIngredient).toHaveBeenCalledWith(
        OLIVE,
        ctx.householdId,
        { amount: 2, expiryDate: null },
        3
      );
      expect(pantry.publish.mock.calls).toEqual([
        ["updated", { item }, { householdId: ctx.householdId }],
      ]);
    });

    it("announces both entries of an edit that folded, and answers the one left", async () => {
      const item = answerEdit(EXISTING, 2, OLIVE);

      await expect(
        caller.edit({ id: OLIVE, version: 1, expiryDate: "2026-12-18" })
      ).resolves.toEqual({ success: true, stale: false, id: EXISTING });
      expect(pantry.publish.mock.calls).toEqual([
        ["updated", { item }, { householdId: ctx.householdId }],
        ["removed", { itemId: OLIVE }, { householdId: ctx.householdId }],
      ]);
    });

    it("announces nothing for an edit that changed nothing", async () => {
      answerEdit(OLIVE, 3);

      await caller.edit({ id: OLIVE, version: 3, amount: 2 });
      expect(pantry.publish).not.toHaveBeenCalled();
    });

    it("answers stale for a version that moved on", async () => {
      pantryRepository.editPantryIngredient.mockResolvedValue({ applied: false, stale: true });

      await expect(caller.edit({ id: OLIVE, version: 1, amount: 2 })).resolves.toEqual({
        success: true,
        stale: true,
        id: null,
      });
      expect(pantry.publish).not.toHaveBeenCalled();
    });
  });

  describe("markUsedUp", () => {
    const usedUp = () => caller.markUsedUp({ id: OLIVE, version: 3 });

    it("announces an entry of several as gone", async () => {
      pantryRepository.useUpPantryIngredient.mockResolvedValue({
        action: "deleted",
        removedId: OLIVE,
      });

      await expect(usedUp()).resolves.toEqual({ success: true, stale: false, id: null });
      expect(pantryRepository.useUpPantryIngredient).toHaveBeenCalledWith(
        OLIVE,
        ctx.householdId,
        3
      );
      expect(pantry.publish.mock.calls).toEqual([
        ["removed", { itemId: OLIVE }, { householdId: ctx.householdId }],
      ]);
    });

    it("announces a food's last entry as run out", async () => {
      const item = { id: OLIVE, runOut: true };

      pantryRepository.useUpPantryIngredient.mockResolvedValue({ action: "runOut", item });

      await expect(usedUp()).resolves.toEqual({ success: true, stale: false, id: OLIVE });
      expect(pantry.publish.mock.calls).toEqual([
        ["updated", { item }, { householdId: ctx.householdId }],
      ]);
    });

    it("answers stale for a version that moved on, and is done for an entry run out already", async () => {
      pantryRepository.useUpPantryIngredient.mockResolvedValue({ action: "stale" });
      await expect(usedUp()).resolves.toEqual({ success: true, stale: true, id: null });

      pantryRepository.useUpPantryIngredient.mockResolvedValue({ action: "noop" });
      await expect(usedUp()).resolves.toEqual({ success: true, stale: false, id: OLIVE });
      expect(pantry.publish).not.toHaveBeenCalled();
    });
  });

  it("announces every entry of a removed food", async () => {
    pantryRepository.removePantryFood.mockResolvedValue(gone(OLIVE, EXISTING));

    await caller.remove({ id: OLIVE });
    expect(pantry.publish.mock.calls.map(([event, payload]) => [event, payload])).toEqual([
      ["removed", { itemId: OLIVE }],
      ["removed", { itemId: EXISTING }],
    ]);
  });

  it("removes an item and tells the household which", async () => {
    const seen = [{ id: OLIVE, version: 3 }];

    await expect(caller.remove({ id: OLIVE, seen, tentative: true })).resolves.toEqual({
      success: true,
      stale: false,
      id: null,
    });
    expect(pantryRepository.removePantryFood).toHaveBeenCalledWith(OLIVE, ctx.householdId, {
      entries: seen,
      tentative: true,
    });
    expect(pantry.publish).toHaveBeenCalledWith(
      "removed",
      { itemId: OLIVE },
      { householdId: ctx.householdId }
    );
  });

  it("announces nothing for an item already gone", async () => {
    pantryRepository.removePantryFood.mockResolvedValue(gone());

    // As the 0.28 app sends it, with nothing seen.
    await caller.remove({ id: OLIVE });
    expect(pantryRepository.removePantryFood).toHaveBeenCalledWith(OLIVE, ctx.householdId, {});
    expect(pantry.publish).not.toHaveBeenCalled();
  });

  it("passes on that an add was unanswered when no entry was named as seen", async () => {
    await caller.remove({ id: OLIVE, tentative: true });
    expect(pantryRepository.removePantryFood).toHaveBeenCalledWith(OLIVE, ctx.householdId, {
      tentative: true,
    });
  });

  it("refuses a removal that names an entry it saw twice", async () => {
    const entry = { id: OLIVE, version: 1 };

    await expect(caller.remove({ id: OLIVE, seen: [entry, entry] })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(pantryRepository.removePantryFood).not.toHaveBeenCalled();
  });

  it("answers stale for a food that changed since it was seen", async () => {
    pantryRepository.removePantryFood.mockResolvedValue({ applied: false, stale: true });

    await expect(caller.remove({ id: OLIVE, seen: [{ id: OLIVE, version: 1 }] })).resolves.toEqual({
      success: true,
      stale: true,
      id: null,
    });
    expect(pantry.publish).not.toHaveBeenCalled();
  });
});
