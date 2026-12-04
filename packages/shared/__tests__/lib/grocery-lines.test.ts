import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { GroceryIngredient } from "@norish/shared/lib/grocery-lines";
import defaultUnits from "@norish/config/units.default.json";
import {
  editedIngredientOf,
  extractLinkedRecipeIds,
  formatEditableIngredient,
  isGroceryIngredient,
} from "@norish/shared/lib/grocery-lines";

const units = defaultUnits as UnitsMap;

const line = (over: Partial<GroceryIngredient> = {}): GroceryIngredient => ({
  id: "i1",
  ingredientId: "food-1",
  ingredientName: "olive oil",
  amount: 2,
  unit: "tbsp",
  systemUsed: "metric",
  order: 0,
  ...over,
});

describe("extractLinkedRecipeIds", () => {
  it("lists each recipe a line links to, once", () => {
    const ids = extractLinkedRecipeIds([
      line({ ingredientName: "[Sauce](id:recipe-1)" }),
      line({ ingredientName: "[Sauce](id:recipe-1) or [Pesto](id:recipe-2)" }),
      line({ ingredientName: "salt" }),
    ]);

    expect(ids).toEqual(["recipe-1", "recipe-2"]);
  });
});

describe("isGroceryIngredient", () => {
  it("keeps a line that names a food", () => {
    expect(isGroceryIngredient(line())).toBeTruthy();
  });

  it("leaves out headings, recipe links, tools and empty names", () => {
    expect(isGroceryIngredient(line({ ingredientName: "# For the sauce" }))).toBeFalsy();
    expect(isGroceryIngredient(line({ ingredientName: "[Sauce](id:recipe-1)" }))).toBeFalsy();
    expect(isGroceryIngredient(line({ ingredientId: null }))).toBeFalsy();
    expect(isGroceryIngredient(line({ ingredientName: "  " }))).toBeFalsy();
  });
});

describe("editedIngredientOf", () => {
  const edit = (text: string, over: Partial<GroceryIngredient> = {}) =>
    editedIngredientOf(text, line(over), units);

  it("reads amount, unit id and name", () => {
    expect(edit("500 g chicken thighs", { unit: "gram" })).toEqual({
      amount: 500,
      unit: "gram",
      name: "chicken thighs",
    });
  });

  it("stores the unit id for a word in any language", () => {
    expect(edit("2 EL Öl")).toEqual({ amount: 2, unit: "tablespoon", name: "Öl" });
  });

  it("reads a fraction and a mixed number", () => {
    expect(edit("1/2 tbsp oil")).toMatchObject({ amount: 0.5 });
    expect(edit("1 1/2 tbsp oil")).toEqual({ amount: 1.5, unit: "tablespoon", name: "oil" });
  });

  it("keeps the line's amount and unit when the text starts with a name", () => {
    expect(edit("chicken thighs", { amount: 3, unit: "gram" })).toEqual({
      amount: 3,
      unit: "gram",
      name: "chicken thighs",
    });
  });

  it("takes no unit when the text gives an amount and none", () => {
    expect(edit("2 eggs", { unit: "gram" })).toEqual({ amount: 2, unit: null, name: "eggs" });
  });

  it("falls back to the line's name when only an amount is left", () => {
    expect(edit("4", { unit: null })).toEqual({ amount: 4, unit: null, name: "olive oil" });
  });
});

describe("formatEditableIngredient", () => {
  const shown = (unit: string) => (unit === "tablespoon" ? "EL" : unit);

  it("joins amount, the unit as shown and name, leaving out what is missing", () => {
    expect(formatEditableIngredient({ amount: 2, unit: "tablespoon", name: "Öl" }, shown)).toBe(
      "2 EL Öl"
    );
    expect(formatEditableIngredient({ amount: null, unit: null, name: "olive oil" }, shown)).toBe(
      "olive oil"
    );
  });
});
