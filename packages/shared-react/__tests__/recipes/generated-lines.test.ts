import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import {
  FOODS,
  generateTexts,
  MARKED_AMOUNT,
  parse,
  TYPED_ZERO,
} from "@norish/shared/__tests__/lib/generated-lines";
import { recipeIngredientOf } from "@norish/shared/lib/ingredient-line";
import { formatUnit } from "@norish/shared/lib/unit-localization";

import { seedIngredientRows } from "../../src/recipes/recipe-editor-rows";

const units = defaultUnits as UnitsMap;
// Parsed once, outside the tests' timer: a parse costs about 2 ms and both modes read every line.
const texts = generateTexts().map((generated) => ({ ...generated, line: parse(generated.text) }));
const json = (line: { amount: unknown; amountMax: unknown; unit: unknown; name: unknown } | null) =>
  line && JSON.stringify([line.amount, line.amountMax, line.unit, line.name]);

describe("text seedIngredientRows writes parses to the same line", () => {
  it.each(["decimal", "fraction"] as const)("in %s mode", (mode) => {
    const failures: string[] = [];

    for (const { text, lang, line } of texts) {
      // A typed zero ("0 EL Öl") keeps today's reading, which no editor text writes back.
      if (!line || TYPED_ZERO.test(text)) continue;
      const [row] = seedIngredientRows(
        [recipeIngredientOf(line, "metric", 0)],
        (unit, amount) => (unit ? formatUnit(unit, lang, units, amount) : ""),
        mode
      );
      const again = parse(row!.text);

      if (json(again) !== json(line)) {
        failures.push(
          `${JSON.stringify(text)} -> ${JSON.stringify(line)} -> ${JSON.stringify(row!.text)} -> ${JSON.stringify(again)}`
        );
      }
    }
    expect(failures).toEqual([]);
  });

  // Every language reads amounts its own way; the editor writes its amounts with a dot.
  it.each(Object.keys(FOODS))("in %s, for the lines with a marked amount", (lang) => {
    const failures: string[] = [];

    for (const { text } of texts) {
      if (!MARKED_AMOUNT.test(text) || TYPED_ZERO.test(text)) continue;
      const line = parse(text, lang);

      if (!line) continue;
      const [row] = seedIngredientRows(
        [recipeIngredientOf(line, "metric", 0)],
        (unit, amount) => (unit ? formatUnit(unit, lang, units, amount) : ""),
        "decimal"
      );
      const again = parse(row!.text, lang);

      if (json(again) !== json(line)) {
        failures.push(`${JSON.stringify(text)} -> ${row!.text} -> ${JSON.stringify(again)}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
