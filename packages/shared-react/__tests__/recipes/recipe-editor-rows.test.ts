import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";

import type { ParsedIngredient } from "../../src/recipes/recipe-editor";
import { seedIngredientRows } from "../../src/recipes/recipe-editor-rows";

const units = defaultUnits as UnitsMap;

describe("a stored line through the editor's text", () => {
  it.each(["2-3 x 400 g tins", "2 x 400 g tins", "Teig 2:", "INGREDIENTI per 12 persone:"])(
    "reads %j back as stored",
    (typed) => {
      const line = parseIngredientLine(typed, units)!;
      const stored: ParsedIngredient = {
        ingredientName: line.name,
        amount: line.amount,
        amountMax: line.amountMax,
        unit: line.unit,
        order: 0,
        systemUsed: "metric",
      };
      const [row] = seedIngredientRows([stored], (unit) => unit ?? "");

      expect(parseIngredientLine(row!.text, units)).toEqual(line);
    }
  );
});
