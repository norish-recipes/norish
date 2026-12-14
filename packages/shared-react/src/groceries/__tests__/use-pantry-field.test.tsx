/** The Pantry field's add rules and the put-on-the-list flow both apps share. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pantryStock } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantryField } from "../use-pantry-field";
import { usePutOnTheList } from "../use-put-on-the-list";
import { createMockPantryIngredient } from "./test-utils";

const mutations = vi.hoisted(() => ({
  add: vi.fn(),
  create: vi.fn(),
}));

vi.mock("../../config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units }) };
});
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient: mutations.add }),
}));
vi.mock("../use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({
    createGroceriesFromData: mutations.create,
  }),
}));

const SALT = createMockPantryIngredient({ id: "p-salt", ingredientId: "i-salt", name: "Salt" });

/** What only the Pantry's own field asks of an add. */
const TYPED = expect.objectContaining({ splitCommas: true });

function field(items = [SALT], locale = "nl") {
  return renderHook(() => usePantryField(items, locale, BASE_SPELLING_RULES)).result;
}

describe("usePantryField", () => {
  beforeEach(() => {
    mutations.add.mockReset();
  });

  it("cannot add an empty field or a food already kept, but can add another", () => {
    const { result } = renderHook(() => usePantryField([SALT], "en", BASE_SPELLING_RULES));

    expect(result.current.canAdd).toBe(false);
    act(() => result.current.setDraft("salt"));
    expect(result.current.canAdd).toBe(false);
    act(() => result.current.setDraft(" pepper "));
    expect(result.current.canAdd).toBe(true);
    expect(result.current.typed).toBe("pepper");
  });

  it("adds a typed name under its own text and empties the field", () => {
    const { result } = renderHook(() => usePantryField([], "en", BASE_SPELLING_RULES));

    act(() => result.current.setDraft("pepper"));
    act(() => result.current.keep("pepper"));

    expect(mutations.add).toHaveBeenCalledWith("pepper", "pepper", pantryStock({}), TYPED);
    expect(result.current.draft).toBe("");
  });

  it("adds a picked food by the name the reader reads it in", () => {
    const { result } = renderHook(() => usePantryField([], "nl", BASE_SPELLING_RULES));
    const food = { ingredientId: "i-onion", name: "onion", localeNames: { nl: "ui" } };

    act(() => result.current.keep(food));

    expect(mutations.add).toHaveBeenCalledWith(food, "ui", pantryStock({}), TYPED);
  });

  it("follows the text until a field is changed, which then keeps its value", () => {
    const result = field([]);

    act(() => result.current.setDraft("2 cans tomatoes 18-12-2026"));
    expect(result.current).toMatchObject({
      typed: "tomatoes",
      amount: 2,
      unit: "can",
      expiryDate: "2026-12-18",
    });
    act(() => result.current.setStock({ amount: 5 }));
    act(() => result.current.setDraft("3 cans tomatoes 19-12-2026"));
    expect(result.current).toMatchObject({ amount: 5, unit: "can", expiryDate: "2026-12-19" });

    // Cleared by hand is changed too.
    act(() => result.current.setStock({ expiryDate: null }));
    act(() => result.current.setDraft("tomatoes 20-12-2026"));
    expect(result.current).toMatchObject({ amount: 5, unit: null, expiryDate: null });
  });

  it("adds the name left with the fields, and starts again", () => {
    const result = field([]);

    act(() => result.current.setDraft("2 cans salt and pepper 18-12-2026"));
    act(() => result.current.setStock({ unit: "bag" }));
    act(() => result.current.keep(result.current.typed));

    expect(mutations.add).toHaveBeenCalledWith(
      "salt and pepper",
      "salt and pepper",
      {
        amount: 2,
        unit: "bag",
        expiryDate: "2026-12-18",
      },
      TYPED
    );
    expect(result.current).toMatchObject({ draft: "", typed: "", ...pantryStock({}) });

    act(() => result.current.setDraft("4 eggs"));
    expect(result.current).toMatchObject({ amount: 4 });
  });

  it("gives a picked food the fields too", () => {
    const result = field([]);
    const food = { ingredientId: "i-onion", name: "onion", localeNames: { nl: "ui" } };

    act(() => result.current.setDraft("2 on 18-12-2026"));
    expect(result.current.typed).toBe("on");
    act(() => result.current.keep(food));

    expect(mutations.add).toHaveBeenCalledWith(
      food,
      "ui",
      {
        amount: 2,
        unit: null,
        expiryDate: "2026-12-18",
      },
      TYPED
    );
  });

  it("keeps nothing and clears nothing while the column can't hold the amount", () => {
    const result = field([]);
    const food = { ingredientId: "i-onion", name: "onion", localeNames: { nl: "ui" } };

    act(() => result.current.setDraft("10000000 on"));
    let added = true;

    act(() => {
      added = result.current.keep(food);
    });

    expect(added).toBe(false);
    expect(mutations.add).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ draft: "10000000 on", amount: 10_000_000 });
  });

  it("refuses a name longer than an entry holds, clearing nothing", () => {
    const result = field([]);
    const long = "a".repeat(101);

    act(() => result.current.setDraft(`2 ${long}`));
    expect(result.current.canAdd).toBe(false);
    let added = true;

    act(() => {
      added = result.current.keep(result.current.typed);
    });

    expect(added).toBe(false);
    expect(mutations.add).not.toHaveBeenCalled();
    expect(result.current.draft).toBe(`2 ${long}`);

    act(() => result.current.setDraft("a".repeat(100)));
    expect(result.current.canAdd).toBe(true);
  });

  it("adds a suggested food plain, whatever the draft says", () => {
    const result = field([]);
    const food = { ingredientId: "i-onion", name: "onion", localeNames: { nl: "ui" } };

    act(() => result.current.setDraft("10000000 cans on 18-12-2026"));
    act(() => result.current.keepPlain(food));

    expect(mutations.add).toHaveBeenCalledWith(food, "ui", pantryStock({}), TYPED);
    expect(result.current.draft).toBe("");
  });

  it("adds a kept food again only with an amount or a date", () => {
    const result = field();

    for (const [text, canAdd] of [
      ["salt", false],
      ["2 salt", true],
      ["salt 18-12-2026", true],
      ["18-12-2026", false],
      ["0.0001 salt", false],
      ["99999999999 salt", false],
    ] as const) {
      act(() => result.current.setDraft(text));
      expect(result.current.canAdd, text).toBe(canAdd);
    }
    act(() => result.current.setDraft("salt"));
    // A unit alone is still a plain add.
    act(() => result.current.setStock({ unit: "gram" }));
    expect(result.current.canAdd).toBe(false);
    act(() => result.current.setStock({ amount: 1 }));
    expect(result.current.canAdd).toBe(true);
  });

  it("adds a comma list though its first food is kept, as an and list", () => {
    const result = field();

    for (const text of ["salt, pepper", "salt and pepper"]) {
      act(() => result.current.setDraft(text));
      expect(result.current.canAdd, text).toBe(true);
    }
    act(() => result.current.setDraft("salt,"));
    expect(result.current.canAdd).toBe(false);

    act(() => result.current.setDraft("2 salt, pepper 18-12-2026"));
    act(() => result.current.keep(result.current.typed));
    expect(mutations.add).toHaveBeenCalledWith(
      "salt, pepper",
      "salt, pepper",
      {
        amount: 2,
        unit: null,
        expiryDate: "2026-12-18",
      },
      TYPED
    );

    act(() => result.current.setDraft("1,5 kg flour"));
    expect(result.current).toMatchObject({ typed: "flour", amount: 1.5 });
  });

  it("folds a comma list into no food whose name its foods make together, as an and list", () => {
    const result = field([createMockPantryIngredient({ id: "p-coconut", name: "coconut milk" })]);

    for (const text of ["coconut, milk", "coconut and milk"]) {
      act(() => result.current.setDraft(text));
      expect(result.current.canAdd, text).toBe(true);
    }
    act(() => result.current.setDraft("coconut milk,"));
    expect(result.current.canAdd).toBe(false);
  });

  it("cannot add what the server reads as naming no food, a unit alone", () => {
    const result = field([], "en");

    for (const [text, canAdd] of [
      ["t", false],
      ["c", false],
      ["g", false],
      ["2 g", false],
      ["1 el", false],
      ["g, tl", false],
      ["bread, g", true],
    ] as const) {
      act(() => result.current.setDraft(text));
      expect(result.current.canAdd, text).toBe(canAdd);
    }
  });

  it("adds a plain name of a food run out or expired", () => {
    for (const gone of [{ runOut: true }, { expiryDate: "2026-12-12" }]) {
      const result = field([{ ...SALT, ...gone }]);

      act(() => result.current.setDraft("salt"));
      expect(result.current.canAdd).toBe(true);
    }
  });
});

describe("usePutOnTheList", () => {
  beforeEach(() => {
    mutations.create.mockReset();
  });

  it("creates one grocery named as read, with no amount", () => {
    mutations.create.mockResolvedValue(["g1"]);
    const { result } = renderHook(() => usePutOnTheList("nl"));

    result.current.put({ name: "onion", localeNames: { nl: "ui" } });

    expect(mutations.create).toHaveBeenCalledWith([{ name: "ui", amount: null, unit: null }], {
      afterPantry: true,
    });
  });

  it("carries a run-out food's last amount and unit, and none of a food still at home", () => {
    mutations.create.mockResolvedValue(["g1"]);
    const { result } = renderHook(() => usePutOnTheList("en"));
    const milk = createMockPantryIngredient({ name: "milk", amount: 2, unit: "liter" });

    result.current.put({ ...milk, runOut: true });
    result.current.put(milk);

    expect(mutations.create.mock.calls).toEqual([
      [[{ name: "milk", amount: 2, unit: "liter" }], { afterPantry: true }],
      [[{ name: "milk", amount: null, unit: null }], { afterPantry: true }],
    ]);
  });

  it("swallows a failed create, which says so itself", async () => {
    mutations.create.mockRejectedValue(new Error("offline refused"));
    const { result } = renderHook(() => usePutOnTheList("en"));

    result.current.put({ name: "salt" });
    await Promise.resolve();
  });
});
