/** The Pantry panel's draft: Remove and Add wait for save, which sends the food as one. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto, RecurringGroceryDto } from "@norish/shared/contracts";
import { groceriesOnTheList } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantryFoodDraft } from "../use-pantry-food-draft";
import { usePantryFoodView } from "../use-pantry-food-view";
import {
  createMockGrocery,
  createMockPantryIngredient,
  createMockRecurringGrocery,
} from "./test-utils";

const mocks = vi.hoisted(() => ({
  groceries: [] as GroceryDto[],
  recurring: [] as RecurringGroceryDto[],
  deleteRecurring: vi.fn(),
  savePantry: vi.fn(),
  deleteGroceries: vi.fn(),
  put: vi.fn(),
  loaded: true,
}));

vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-14" }));
vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("../use-groceries-query", () => ({
  useLinesOnTheList: (food: Parameters<typeof groceriesOnTheList>[1]) =>
    mocks.loaded
      ? groceriesOnTheList(mocks.groceries, food, BASE_SPELLING_RULES).map((grocery) => ({
          grocery,
          recurring: mocks.recurring.find((r) => r.id === grocery.recurringGroceryId) ?? null,
        }))
      : null,
}));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ savePantryFood: mocks.savePantry }),
}));
vi.mock("../use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({
    deleteGroceries: mocks.deleteGroceries,
    deleteRecurringGrocery: mocks.deleteRecurring,
  }),
}));
vi.mock("../use-put-on-the-list", () => ({ usePutOnTheList: () => ({ put: mocks.put }) }));

const ONION = createMockPantryIngredient({ id: "p-onion", ingredientId: "i-onion", name: "onion" });

const PEPPER = createMockPantryIngredient({
  id: "p-pepper",
  ingredientId: "i-pepper",
  name: "pepper",
});

const draft = (food = ONION) =>
  renderHook((f) => usePantryFoodDraft(f, "en", [f]), { initialProps: food });
const REMOVED = {
  id: "p-onion",
  entries: [{ id: "p-onion", version: 1 }],
  remove: true,
};

describe("usePantryFoodDraft", () => {
  beforeEach(() => {
    mocks.loaded = true;
    mocks.groceries = [];
    mocks.recurring = [];
    mocks.deleteRecurring.mockReset();
    mocks.savePantry.mockReset().mockReturnValue(true);
    mocks.deleteGroceries.mockReset();
    mocks.put.mockReset();
  });

  it("starts as the food stands, and saving then does nothing", () => {
    mocks.groceries = [createMockGrocery({ id: "g1", name: "onions", ingredientId: "i-onion" })];
    const { result } = draft();

    expect(result.current).toMatchObject({ keep: true, inGroceries: true, dirty: false });
    act(() => result.current.save());
    expect(mocks.savePantry).not.toHaveBeenCalled();
    expect(mocks.deleteGroceries).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it("Remove then Add again leaves it unchanged", () => {
    const { result } = draft();

    act(() => result.current.setKeep(false));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.setKeep(true));
    expect(result.current.dirty).toBe(false);
  });

  it("saves a removal from the Pantry", () => {
    const { result } = draft();

    act(() => result.current.setKeep(false));
    act(() => result.current.save());
    expect(mocks.savePantry).toHaveBeenCalledWith(REMOVED);
  });

  it("deletes every matching unchecked grocery, a typed one too", () => {
    mocks.groceries = [
      createMockGrocery({ id: "g1", name: "olijfolie", ingredientId: "i-onion" }),
      createMockGrocery({ id: "g2", name: "Onions", ingredientId: null }),
      createMockGrocery({ id: "g3", name: "onions", ingredientId: "i-onion", isDone: true }),
      createMockGrocery({ id: "g4", name: "milk", ingredientId: "i-milk" }),
    ];
    const { result } = draft();

    act(() => result.current.setInGroceries(false));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.save());
    expect(mocks.deleteGroceries.mock.calls).toEqual([[["g1", "g2"]]]);
    expect(mocks.savePantry).not.toHaveBeenCalled();
  });

  it("puts the food in groceries when none is to buy", () => {
    const { result } = draft();

    expect(result.current.inGroceries).toBe(false);
    act(() => result.current.setInGroceries(true));
    act(() => result.current.save());
    expect(mocks.put).toHaveBeenCalledWith(ONION);
    expect(mocks.deleteGroceries).not.toHaveBeenCalled();
  });

  it("Remove then Add on the groceries row leaves it unchanged, even if a housemate clears the line", () => {
    mocks.groceries = [createMockGrocery({ id: "g1", name: "onions", ingredientId: "i-onion" })];
    const { result, rerender } = draft();

    act(() => result.current.setInGroceries(false));
    act(() => result.current.setInGroceries(true));
    expect(result.current.dirty).toBe(false);
    mocks.groceries = [];
    rerender(ONION);
    expect(result.current).toMatchObject({ inGroceries: false, dirty: false });
  });

  it("saves a Pantry removal and a groceries removal together", () => {
    mocks.groceries = [createMockGrocery({ id: "g1", name: "onions", ingredientId: "i-onion" })];
    const { result } = draft();

    act(() => result.current.setKeep(false));
    act(() => result.current.setInGroceries(false));
    act(() => result.current.save());
    expect(mocks.savePantry).toHaveBeenCalledWith(REMOVED);
    expect(mocks.deleteGroceries).toHaveBeenCalledWith(["g1"]);
  });

  it("deletes a repeating line through its repeat, as the list does", () => {
    mocks.recurring = [createMockRecurringGrocery({ id: "r1" })];
    mocks.groceries = [
      createMockGrocery({
        id: "g1",
        name: "onions",
        ingredientId: "i-onion",
        recurringGroceryId: "r1",
      }),
    ];
    const { result } = draft();

    act(() => result.current.setInGroceries(false));
    act(() => result.current.save());
    expect(mocks.deleteRecurring).toHaveBeenCalledWith("r1");
    expect(mocks.deleteGroceries).not.toHaveBeenCalled();
  });

  it("keeps both choices made in one batch", () => {
    mocks.groceries = [createMockGrocery({ id: "g1", name: "onions", ingredientId: "i-onion" })];
    const { result } = draft();

    act(() => {
      result.current.setKeep(false);
      result.current.setInGroceries(false);
    });
    expect(result.current).toMatchObject({ keep: false, inGroceries: false, dirty: true });
  });

  it("applies a draft once: a second save does nothing until the draft changes", () => {
    const { result } = draft();

    act(() => result.current.setKeep(false));
    act(() => result.current.save());
    act(() => result.current.save());
    expect(mocks.savePantry).toHaveBeenCalledTimes(1);
    act(() => result.current.setInGroceries(true));
    act(() => result.current.save());
    expect(mocks.put).toHaveBeenCalledTimes(1);
  });

  it("leaves groceries alone until the list has loaded", () => {
    mocks.loaded = false;
    const { result } = draft();

    expect(result.current.groceriesKnown).toBe(false);
    act(() => result.current.setInGroceries(true));
    act(() => result.current.setKeep(false));
    act(() => result.current.save());
    expect(mocks.put).not.toHaveBeenCalled();
    expect(mocks.deleteGroceries).not.toHaveBeenCalled();
    expect(mocks.savePantry).toHaveBeenCalledWith(REMOVED);
  });

  it("keeps a restock a housemate's restock overtakes, until Undo or Save", () => {
    const out = { ...ONION, runOut: true, amount: 2 };
    const restocked = { ...ONION, amount: 3, version: 2 };
    const { result, rerender } = draft(out);

    act(() => result.current.setRestock({ amount: 5, unit: null, expiryDate: "2026-12-20" }));
    rerender(restocked);
    expect(result.current).toMatchObject({ dirty: true, restock: { amount: 5 } });

    // The housemate's entry used up as well: the restock still leaves the food at home.
    act(() => result.current.setUsed(restocked, true));
    expect(result.current.runsOut).toBe(false);
    act(() => result.current.setUsed(restocked, false));
    act(() => result.current.save());
    expect(mocks.savePantry).toHaveBeenCalledWith({
      id: "p-onion",
      entries: [],
      restock: {
        id: expect.any(String),
        ingredientId: "i-onion",
        amount: 5,
        unit: null,
        expiryDate: "2026-12-20",
      },
    });

    // Saved, it is an entry of the food and no longer beside them.
    expect(result.current.restock).toBeNull();
  });

  describe("its entries", () => {
    const old = createMockPantryIngredient({ ...ONION, id: "p-old", amount: 2 });
    const fresh = createMockPantryIngredient({ ...ONION, id: "p-new", amount: 4 });
    const both = () => renderHook(() => usePantryFoodDraft(old, "en", [old, fresh]));

    it("holds Used and edits until save, with Undo", () => {
      const { result } = both();

      act(() => result.current.setUsed(old, true));
      act(() => result.current.setEdit(fresh, { amount: 5, unit: null, expiryDate: null }));
      expect(result.current).toMatchObject({ dirty: true, runsOut: false });
      expect(result.current.asEdited(fresh).amount).toBe(5);
      expect(mocks.savePantry).not.toHaveBeenCalled();
      act(() => result.current.save());
      expect(mocks.savePantry.mock.calls).toEqual([
        [
          {
            id: "p-old",
            entries: [
              { id: "p-old", version: 1, used: true },
              { id: "p-new", version: 1, edit: { amount: 5 } },
            ],
          },
        ],
      ]);

      act(() => result.current.setUsed(old, false));
      act(() => result.current.setEdit(fresh, { amount: 4, unit: null, expiryDate: null }));
      expect(result.current.dirty).toBe(false);
    });

    it("says when saving leaves the food run out, and drops entry changes on Remove", () => {
      const { result } = both();

      act(() => result.current.setUsed(old, true));
      act(() => result.current.setUsed(fresh, true));
      expect(result.current.runsOut).toBe(true);
      act(() => result.current.setKeep(false));
      expect(result.current.runsOut).toBe(false);
      act(() => result.current.save());
      expect(mocks.savePantry.mock.calls).toEqual([
        [
          {
            id: "p-old",
            entries: [
              { id: "p-old", version: 1 },
              { id: "p-new", version: 1 },
            ],
            remove: true,
          },
        ],
      ]);
    });
  });
});

describe("usePantryFoodView", () => {
  const out = { ...ONION, runOut: true, amount: 2 };
  const view = (restocking: boolean, ...entries: (typeof ONION)[]) =>
    renderHook((held) => usePantryFoodView({ key: "i-onion", entries: held }, "en", restocking), {
      initialProps: entries,
    });

  beforeEach(() => {
    mocks.loaded = true;
    mocks.groceries = [];
    mocks.savePantry.mockReset().mockReturnValue(true);
  });

  it("opened on the restock, saves it at once with the rest of the draft", () => {
    const { result } = view(true, out);

    expect(result.current.step).toMatchObject({
      saves: true,
      initial: { amount: 2, expiryDate: null },
    });
    act(() => result.current.step!.done({ amount: 5, unit: null, expiryDate: null }));

    expect(mocks.savePantry).toHaveBeenCalledOnce();
    expect(mocks.savePantry).toHaveBeenCalledWith({
      id: out.id,
      entries: [],
      restock: expect.objectContaining({ amount: 5, unit: null, expiryDate: null }),
    });
  });

  it("restocks once for two Save presses before it renders", () => {
    const { result } = view(true, out);
    const step = result.current.step!;

    act(() => {
      step.done({ amount: 5, unit: null, expiryDate: null });
      step.done({ amount: 5, unit: null, expiryDate: null });
    });

    expect(mocks.savePantry).toHaveBeenCalledOnce();
  });

  it("goes back from the restock it opened on to the food, whose Restock is Done", () => {
    const { result } = view(true, out);

    act(() => result.current.step!.back());
    expect(result.current).toMatchObject({ step: null, runOut: true });
    act(() => result.current.restock());
    expect(result.current.step?.saves).toBe(false);
    act(() => result.current.step!.done({ amount: 5, unit: null, expiryDate: null }));
    expect(mocks.savePantry).not.toHaveBeenCalled();
    expect(result.current.restocked?.entry).toMatchObject({ amount: 5 });
  });

  it("stays on the restock a housemate overtakes, then lists it beside theirs, with Undo", () => {
    const { result, rerender } = view(false, out);

    act(() => result.current.restock());
    expect(result.current.step?.initial).toMatchObject({ amount: 2, expiryDate: null });
    rerender([{ ...ONION, amount: 3, version: 2 }]);
    act(() => result.current.step!.done({ amount: 5, unit: null, expiryDate: null }));

    expect(result.current).toMatchObject({ step: null, runOut: false });
    expect(result.current.entries.map(({ entry }) => entry.amount)).toEqual([3]);
    expect(result.current.restocked?.entry).toMatchObject({ amount: 5, runOut: false });
    act(() => result.current.restocked!.undo());
    expect(result.current.restocked).toBeNull();
  });

  it("holds a restock while another entry takes the place of the one it opened on", () => {
    const { result, rerender } = view(false, { ...out, ingredientId: "" });

    act(() => result.current.restock());
    act(() => result.current.step!.done({ amount: 5, unit: null, expiryDate: null }));
    rerender([{ ...ONION, id: "p-theirs", amount: 3 }]);

    expect(result.current.restocked?.entry).toMatchObject({ amount: 5 });
  });

  it("says a food ran out until a restock is held", () => {
    const { result } = view(false, out);

    expect(result.current).toMatchObject({ runOut: true, entries: [], step: null });
    act(() => result.current.restock());
    act(() => result.current.step!.done({ amount: 2, unit: null, expiryDate: null }));
    expect(result.current).toMatchObject({ runOut: false, entries: [] });
  });

  it("edits an entry on a step of its own, and calls using up an expired one thrown away", () => {
    const { result, rerender } = view(false, { ...ONION, expiryDate: "2026-12-13" }, PEPPER);

    expect(result.current.entries.map(({ gone }) => gone)).toEqual(["thrownAway", "used"]);
    act(() => result.current.entries[0]!.edit());
    act(() => result.current.step!.done({ amount: 4, unit: null, expiryDate: "2026-12-20" }));
    expect(result.current.entries[0]).toMatchObject({ entry: { amount: 4 }, gone: "used" });

    // An entry a housemate takes out while it is edited leads back to the food.
    act(() => result.current.entries[1]!.edit());
    rerender([ONION]);
    expect(result.current.step).toBeNull();
  });

  it("drops an edit of an entry a housemate used up, so a restock is all Save sends", () => {
    const { result, rerender } = view(false, ONION);

    act(() => result.current.entries[0]!.edit());
    act(() => result.current.step!.done({ amount: 4, unit: null, expiryDate: null }));
    expect(result.current.draft.dirty).toBe(true);
    rerender([{ ...out, version: 2 }]);
    expect(result.current).toMatchObject({ runOut: true, draft: { dirty: false } });

    act(() => result.current.restock());
    act(() => result.current.step!.done({ amount: 5, unit: null, expiryDate: null }));
    act(() => result.current.draft.save());
    expect(mocks.savePantry).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ entries: [], restock: expect.objectContaining({ amount: 5 }) })
    );
    // While the panel slides away the restock is the food's own entry, not one beside it.
    rerender([{ ...ONION, amount: 5, id: "p-restock" }]);
    expect(result.current.restocked).toBeNull();
  });

  it("drops a change of an entry that is gone, and leaves the step of one that ran out", () => {
    const other = { ...ONION, id: "p-other" };
    const { result, rerender } = view(false, ONION, other);

    act(() => result.current.entries[0]!.edit());
    act(() => result.current.step!.done({ amount: 4, unit: null, expiryDate: null }));
    act(() => result.current.entries[1]!.setUsed(true));
    rerender([other]);
    act(() => result.current.draft.save());
    expect(mocks.savePantry).toHaveBeenCalledExactlyOnceWith({
      id: "p-other",
      entries: [{ id: "p-other", version: 1, used: true }],
    });

    rerender([ONION]);
    act(() => result.current.entries[0]!.edit());
    rerender([{ ...out, version: 2 }]);
    expect(result.current).toMatchObject({ step: null, runOut: true });
  });
});
