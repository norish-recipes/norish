import { describe, expect, it } from "vitest";

import { pantryAddList } from "../utils/pantry-add-rows";

const oil = { id: "i-oil", name: "Olive oil", localeNames: {} };
const milk = { id: "i-milk", name: "Milk", localeNames: { nl: "Melk" } };
const eggs = {
  key: "i-egg",
  entries: [
    {
      id: "p1",
      userId: "u",
      ingredientId: "i-egg",
      name: "Eggs",
      amount: null,
      unit: null,
      expiryDate: null,
      runOut: false,
      version: 1,
      ancestorIds: [],
      localeNames: {},
    },
  ],
};
const suggestion = (name: string, recipeCount = 2) => ({
  ingredientId: `i-${name}`,
  name,
  localeNames: {},
  recipeCount,
});
const offered = ["a", "b", "c", "d", "e", "f", "g"].map((name) => suggestion(name));
const base = { blank: true, isRead: true, offered, showAll: false, known: [], matches: [oil] };

describe("pantryAddList", () => {
  it("offers the first suggestions with their recipe count, the header and Show more", () => {
    const list = pantryAddList(base, "en");

    expect(list.rows.map((row) => row.foodId)).toEqual(["i-a", "i-b", "i-c", "i-d", "i-e", "i-f"]);
    expect(list.rows[0]?.recipeCount).toBe(2);
    expect(list.rows[0]?.keeps).toEqual({ ingredientId: "i-a", name: "a", localeNames: {} });
    expect([list.fromYourRecipes, list.more]).toEqual([true, true]);
    expect(pantryAddList({ ...base, showAll: true }, "en")).toMatchObject({ more: false });
    expect(pantryAddList({ ...base, showAll: true }, "en").rows).toHaveLength(7);
  });

  it("lists the foods already kept, with nothing to add, then the ones found", () => {
    const list = pantryAddList({ ...base, blank: false, known: [eggs], matches: [milk] }, "nl");

    expect(list.rows.map((row) => [row.name, row.keeps?.ingredientId ?? null])).toEqual([
      ["Eggs", null],
      ["Melk", "i-milk"],
    ]);
    expect(list.rows.map((row) => row.edge)).toEqual([
      { top: true, bottom: false },
      { top: false, bottom: true },
    ]);
    expect([list.fromYourRecipes, list.more]).toEqual([false, false]);
  });

  it("suggests nothing until the Pantry is read, or with nothing to offer", () => {
    for (const input of [
      { ...base, isRead: false },
      { ...base, offered: [] },
    ]) {
      expect(pantryAddList(input, "en")).toEqual({
        rows: [],
        fromYourRecipes: false,
        more: false,
      });
    }
  });
});
