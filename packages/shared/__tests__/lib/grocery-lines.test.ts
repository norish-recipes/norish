import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { GroceryIngredient } from "@norish/shared/lib/grocery-lines";
import defaultUnits from "@norish/config/units.default.json";
import {
  editedIngredientOf,
  extractLinkedRecipeIds,
  formatEditableIngredient,
  isGroceryIngredient,
  isLineEdited,
  readGroceryList,
} from "@norish/shared/lib/grocery-lines";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";
import { createUnitFormatter } from "@norish/shared/lib/unit-localization";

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

  it("reads an amount glued to the name", () => {
    expect(edit("6eggs, beaten", { amount: 2, unit: null, ingredientName: "eggs" })).toEqual({
      amount: 6,
      unit: null,
      name: "eggs, beaten",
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

  // What the text doesn't say stays the line's; a name of its own makes it a full line.
  it.each([
    ["3", { amount: 3, unit: "tablespoon", name: "Olivenöl" }],
    ["1 1/2", { amount: 1.5, unit: "tablespoon", name: "Olivenöl" }],
    ["1,000", { amount: 1, unit: "tablespoon", name: "Olivenöl" }],
    ["½", { amount: 0.5, unit: "tablespoon", name: "Olivenöl" }],
    ["2 tbsp", { amount: 2, unit: "tablespoon", name: "Olivenöl" }],
    ["3 EL", { amount: 3, unit: "tablespoon", name: "Olivenöl" }],
    ["3 tsp", { amount: 3, unit: "teaspoon", name: "Olivenöl" }],
    ["Olive oil", { amount: 2, unit: "tablespoon", name: "Olive oil" }],
    ["2 eggs", { amount: 2, unit: null, name: "eggs" }],
    ["3 EL Rapsöl", { amount: 3, unit: "tablespoon", name: "Rapsöl" }],
    ["n. B. Salz", { amount: null, unit: "to_taste", name: "Salz" }],
    ["Olive oil:", { amount: 2, unit: "tablespoon", name: "Olive oil:" }],
    // A typed range buys its upper amount.
    ["1-3", { amount: 3, unit: "tablespoon", name: "Olivenöl" }],
    ["1-3 EL", { amount: 3, unit: "tablespoon", name: "Olivenöl" }],
    ["1–3 EL Olivenöl", { amount: 3, unit: "tablespoon", name: "Olivenöl" }],
    ["1 bis 3 EL", { amount: 3, unit: "tablespoon", name: "Olivenöl" }],
  ])("reads %j on the line 2 tablespoon Olivenöl", (text, expected) => {
    expect(edit(text, { amount: 2, unit: "tablespoon", ingredientName: "Olivenöl" })).toEqual(
      expected
    );
  });

  it.each([
    ["3×", 3],
    ["3 ×", 3],
    ["3x", 3],
    ["3", 3],
    ["0×", null],
    ["0 ×", null],
  ])("reads %j as the amount alone of a line without a unit", (text, amount) => {
    expect(edit(text, { amount: 2, unit: null, ingredientName: "eggs" })).toEqual({
      amount,
      unit: null,
      name: "eggs",
    });
  });

  // What the amount fields of By groceries start from, on web and on iPhone.
  it.each(["formatAmountUnit", "formatSpacedAmountUnit"] as const)(
    "reads what %s shows of an amount without a unit back as that amount",
    (format) => {
      const show = createUnitFormatter({ locale: "en", units })[format];
      const readBack = (amount: number) =>
        edit(show(amount, null), { amount: 2, unit: null, ingredientName: "eggs" });

      expect(readBack(3)).toEqual({ amount: 3, unit: null, name: "eggs" });
      expect(readBack(0)).toEqual({ amount: null, unit: null, name: "eggs" });
    }
  );

  it.each([
    ["500 g", { amount: 500, unit: "gram", name: "flour" }],
    ["500", { amount: 500, unit: "gram", name: "flour" }],
    ["1,000", { amount: 1000, unit: "gram", name: "flour" }],
    ["2 eggs", { amount: 2, unit: null, name: "eggs" }],
    ["1 kg", { amount: 1, unit: "kilogram", name: "flour" }],
    // Zero is no amount, as the recipe editor stores it, never a name.
    ["0", { amount: null, unit: "gram", name: "flour" }],
    ["00", { amount: null, unit: "gram", name: "flour" }],
    ["0.0", { amount: null, unit: "gram", name: "flour" }],
    ["0,0", { amount: null, unit: "gram", name: "flour" }],
    ["0 g", { amount: null, unit: "gram", name: "flour" }],
    ["0g", { amount: null, unit: "gram", name: "flour" }],
    ["0 g flour", { amount: null, unit: "gram", name: "flour" }],
    ["0g flour", { amount: null, unit: "gram", name: "flour" }],
    ["0 eggs", { amount: null, unit: null, name: "eggs" }],
    ["0.5", { amount: 0.5, unit: "gram", name: "flour" }],
    ["0,5", { amount: 0.5, unit: "gram", name: "flour" }],
    ["05", { amount: 5, unit: "gram", name: "flour" }],
    ["½", { amount: 0.5, unit: "gram", name: "flour" }],
    ["10", { amount: 10, unit: "gram", name: "flour" }],
  ])("reads %j on the line 200 gram flour", (text, expected) => {
    expect(edit(text, { amount: 200, unit: "gram", ingredientName: "flour" })).toEqual(expected);
  });

  // "1,000" typed alone is a thousand only on a unit that small; on kilogram, litre or no unit it is 1.
  it.each([
    ["kilogram", 1],
    ["liter", 1],
    [null, 1],
    ["milliliter", 1000],
    ["milligram", 1000],
  ])('reads "1,000" on a %s row', (unit, amount) => {
    expect(edit("1,000", { amount: 2, unit, ingredientName: "flour" })).toEqual({
      amount,
      unit,
      name: "flour",
    });
  });

  // A unit the units map doesn't know stays the line's while the text still opens with it.
  it.each([
    ["3 Trays", { amount: 3, unit: "Trays", name: "eggs" }],
    ["3 Trays eggs", { amount: 3, unit: "Trays", name: "eggs" }],
    ["0", { amount: null, unit: "Trays", name: "eggs" }],
    ["0 Trays", { amount: null, unit: "Trays", name: "eggs" }],
    ["0 Trays eggs", { amount: null, unit: "Trays", name: "eggs" }],
    ["Trays brown eggs", { amount: 2, unit: "Trays", name: "brown eggs" }],
    ["3 Crates eggs", { amount: 3, unit: null, name: "Crates eggs" }],
    ["0 eggs", { amount: null, unit: null, name: "eggs" }],
    ["Trays eggs", { amount: 2, unit: "Trays", name: "eggs" }],
    ["Trays", { amount: 2, unit: "Trays", name: "eggs" }],
    ["3 trays", { amount: 3, unit: "Trays", name: "eggs" }],
    ["3 TRAYS", { amount: 3, unit: "Trays", name: "eggs" }],
    // Only the parser drops "of", and only after a unit it knows.
    ["3 Trays of eggs", { amount: 3, unit: "Trays", name: "of eggs" }],
  ])("reads %j on the line 2 Trays eggs", (text, expected) => {
    expect(edit(text, { amount: 2, unit: "Trays", ingredientName: "eggs" })).toEqual(expected);
  });

  it.each([
    ["3", { amount: 3, unit: "to_taste", name: "salt" }],
    ["Pfeffer", { amount: null, unit: "to_taste", name: "Pfeffer" }],
    ["n. B. Pfeffer", { amount: null, unit: "to_taste", name: "Pfeffer" }],
  ])("reads %j on the line to_taste salt", (text, expected) => {
    expect(edit(text, { amount: null, unit: "to_taste", ingredientName: "salt" })).toEqual(
      expected
    );
  });

  it.each([
    ["3", "gram", { amount: 3, unit: "gram", name: "flour" }],
    ["2 eggs", "gram", { amount: 2, unit: null, name: "eggs" }],
    ["Olive oil", "gram", { amount: null, unit: "gram", name: "Olive oil" }],
    ["3", null, { amount: 3, unit: null, name: "flour" }],
    ["2 eggs", null, { amount: 2, unit: null, name: "eggs" }],
    ["Olive oil", null, { amount: null, unit: null, name: "Olive oil" }],
  ])("reads %j on a line with no amount and unit %j", (text, unit, expected) => {
    expect(edit(text, { amount: null, unit, ingredientName: "flour" })).toEqual(expected);
  });

  // The parse reads a unit only after an amount; a spelling of the line's own unit stays its unit.
  it.each([
    ["EL Öl", { amount: 2, unit: "tablespoon", ingredientName: "Öl" }, "Öl"],
    ["EL", { amount: 2, unit: "tablespoon", ingredientName: "Öl" }, "Öl"],
    ["tablespoon Öl", { amount: 2, unit: "tablespoon", ingredientName: "Öl" }, "Öl"],
    ["kg flour", { amount: 200, unit: "gram", ingredientName: "flour" }, "kg flour"],
  ])("reads the unit word for %j", (text, over, name) => {
    expect(edit(text, over)).toEqual({ amount: over.amount, unit: over.unit, name });
  });

  it("falls back to the line's name when only an amount is left", () => {
    expect(edit("4", { unit: null })).toEqual({ amount: 4, unit: null, name: "olive oil" });
  });
});

describe("isLineEdited", () => {
  it("takes a field left as it was, or never opened, for no edit", () => {
    expect(isLineEdited(null, "2 g rice")).toBe(false);
    expect(isLineEdited("2 g rice", "2 g rice")).toBe(false);
    expect(isLineEdited("2 g rice ", "2 g rice")).toBe(false);
    expect(isLineEdited("3 g rice", "2 g rice")).toBe(true);
    expect(isLineEdited("", "2 g rice")).toBe(true);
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

describe("readGroceryList", () => {
  const numberedRead = (text: string) => readGroceryList(text, [], BASE_SPELLING_RULES);

  it("takes numbers off only where the lines count as a list does", () => {
    expect(numberedRead("2024. Rioja\ncheese")).toEqual(["2024. Rioja", "cheese"]);
    expect(numberedRead("100) item\n200) other")).toEqual(["100) item", "200) other"]);
    expect(numberedRead("[ ] 1. rice\n[ ] 2. oil")).toEqual(["rice", "oil"]);
    expect(numberedRead("1. [ ] rice\n2. [ ] oil")).toEqual(["rice", "oil"]);
    expect(numberedRead("1. rice\n2. oil\n3. eggs")).toEqual(["rice", "oil", "eggs"]);
    expect(numberedRead("1) rice\n2) oil")).toEqual(["rice", "oil"]);
    expect(numberedRead("2 eggs\n1.5 l milk")).toEqual(["2 eggs", "1.5 l milk"]);
    expect(numberedRead("2.5 l milk\n3 apples")).toEqual(["2.5 l milk", "3 apples"]);
    expect(numberedRead("2. eggs")).toEqual(["2. eggs"]);
  });

  const read = (text: string, kept: Parameters<typeof readGroceryList>[1] = []) =>
    readGroceryList(text, kept, BASE_SPELLING_RULES);

  it("separates foods by comma and by line break", () => {
    expect(read("milk, eggs, bin bags")).toEqual(["milk", "eggs", "bin bags"]);
    expect(read("milk\r\neggs\nbin bags")).toEqual(["milk", "eggs", "bin bags"]);
  });

  it("drops blank lines, bullets and checkbox marks", () => {
    expect(read("• milk\n\n- [ ] eggs\n* [x] bread\n☐ rice\n✔️ oil\n-\n[ ]\n")).toEqual([
      "milk",
      "eggs",
      "bread",
      "rice",
      "oil",
    ]);
  });

  it("keeps a preparation with the food before it", () => {
    expect(read("onions, diced")).toEqual(["onions, diced"]);
    expect(read("milk, onions, finely chopped")).toEqual(["milk", "onions, finely chopped"]);
  });

  it("keeps a food the Pantry knows by its commas whole", () => {
    const kept = [{ ingredientId: "i1", name: "salt, sea" }];

    expect(read("salt, sea", kept)).toEqual(["salt, sea"]);
    expect(read("salt, sea")).toEqual(["salt", "sea"]);
  });

  it("separates nothing at a decimal comma", () => {
    expect(read("1,5 l melk, 2 uien")).toEqual(["1,5 l melk", "2 uien"]);
    expect(read("1,5 l milk")).toEqual(["1,5 l milk"]);
  });

  it("drops the numbers of a pasted numbered list, and no amount", () => {
    expect(read("1. rice\n2. oil")).toEqual(["rice", "oil"]);
    expect(read("1) rice\n2) oil")).toEqual(["rice", "oil"]);
    expect(read("2 eggs\n1.5 l milk")).toEqual(["2 eggs", "1.5 l milk"]);
    expect(read("1.5 kg flour")).toEqual(["1.5 kg flour"]);
    expect(read("2. eggs")).toEqual(["2. eggs"]);
  });

  it("drops a trailing comma from one food", () => {
    expect(read("milk, ")).toEqual(["milk"]);
  });

  it("is empty for a text of nothing", () => {
    expect(read("  \n ")).toEqual([]);
  });
});
