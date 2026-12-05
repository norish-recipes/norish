import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";

import {
  createIngredientRow,
  ingredientRowsToLines,
  parseIngredientRow,
} from "../../src/recipes/recipe-editor-rows";

const units = defaultUnits as UnitsMap;
const rows = (...texts: string[]) => texts.map((text) => createIngredientRow(text));

describe("the editor's row language", () => {
  it("reads every row in the language the rows vote for, over the reader's", () => {
    const lines = ingredientRowsToLines(
      rows("1.000 g Mehl", "2 EL Öl", "1 Prise Salz", "1 Bund Petersilie"),
      units,
      "metric",
      "en"
    );

    expect(lines[0]).toMatchObject({ amount: 1000, unit: "gram", ingredientName: "Mehl" });
  });

  it("reads rows that vote for none in the reader's language", () => {
    const typed = rows("1.000 g Mehl");

    expect(ingredientRowsToLines(typed, units, "metric", "de")[0]?.amount).toBe(1000);
    expect(ingredientRowsToLines(typed, units, "metric", "en")[0]?.amount).toBe(1);
    expect(ingredientRowsToLines(typed, units, "metric")[0]?.amount).toBe(1);
  });

  it("keeps one cached parse per language", () => {
    const [row] = rows("1,500 g flour");

    expect(parseIngredientRow(row!, 0, units, "metric", "en")?.amount).toBe(1500);
    expect(parseIngredientRow(row!, 0, units, "metric", "de")?.amount).toBe(1.5);
    expect(parseIngredientRow(row!, 0, units, "metric", "en")?.amount).toBe(1500);
  });
});
