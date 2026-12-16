/**
 * Hebrew recipe lines, against the real shipped units configuration: what the
 * parser returns for lines as Israeli recipe sites write them.
 */

import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";

const units = defaultUnits as UnitsMap;
const parse = (line: string) => parseIngredientLine(line, units)!;

describe("Hebrew ingredient lines", () => {
  it.each([
    ["2 כוסות קמח", { amount: 2, unit: "cup", name: "קמח" }],
    ["1 כף שמן זית", { amount: 1, unit: "tablespoon", name: "שמן זית" }],
    ["½ כפית מלח", { amount: 0.5, unit: "teaspoon", name: "מלח" }],
    ["1 1/2 כוס סוכר", { amount: 1.5, unit: "cup", name: "סוכר" }],
    ["200 גרם חמאה רכה", { amount: 200, unit: "gram", name: "חמאה רכה" }],
    ["1.5 ליטר מים", { amount: 1.5, unit: "liter", name: "מים" }],
    ["2 שיני שום כתושות", { amount: 2, unit: "clove", name: "שום כתושות" }],
    ["1 גביע שמנת חמוצה", { amount: 1, unit: "tub", name: "שמנת חמוצה" }],
    ["1 שקיק אבקת אפייה", { amount: 1, unit: "pouch", name: "אבקת אפייה" }],
    ["1 צרור פטרוזיליה", { amount: 1, unit: "bunch", name: "פטרוזיליה" }],
    ["4 פרוסות לחם", { amount: 4, unit: "slice", name: "לחם" }],
    ["1 פחית חומוס", { amount: 1, unit: "can", name: "חומוס" }],
    ["1 כף גדושה קקאו", { amount: 1, unit: "heaping_tablespoon", name: "קקאו" }],
    ["3 ביצים גדולות", { amount: 3, unit: null, name: "ביצים גדולות" }],
  ])("reads %s", (line, expected) => {
    expect(parse(line)).toMatchObject(expected);
  });

  it("reads a pinch without an amount", () => {
    expect(parse("קורט מלח")).toMatchObject({ amount: null, unit: "pinch", name: "מלח" });
  });

  it("reads a range with a dash or with the Hebrew word for it", () => {
    for (const line of ["2-3 כפות דבש", "2 עד 3 כפות דבש"]) {
      expect(parse(line)).toMatchObject({
        amount: 2,
        amountMax: 3,
        unit: "tablespoon",
        name: "דבש",
      });
    }
  });

  it("reads a section title as a heading", () => {
    expect(parse("לבצק:")).toMatchObject({ amount: null, unit: null, name: "# לבצק" });
  });
});
