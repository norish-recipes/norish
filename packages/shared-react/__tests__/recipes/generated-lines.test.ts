import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { generateTexts } from "@norish/shared/__tests__/lib/generated-lines";
import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { formatUnit } from "@norish/shared/lib/unit-localization";

import type { ParsedIngredient } from "../../src/recipes/recipe-editor";
import { seedIngredientRows } from "../../src/recipes/recipe-editor-rows";

const units = defaultUnits as UnitsMap;
// A text parses once: the fraction mode mostly writes the text the decimal mode did.
const cache = new Map<string, ReturnType<typeof parseIngredientLine>>();
const parse = (text: string) =>
  cache.get(text) ?? cache.set(text, parseIngredientLine(text, units)).get(text)!;
// A name that opens with a range word and a number ("or 3 EL Öl") reads as a range written back.
const RANGE_THEN_NUMBER = new RegExp(
  `^(?:${Object.values(RANGE_WORDS_BY_LANGUAGE).flat().join("|")})\\s+\\d`,
  "iu"
);

describe("text seedIngredientRows writes parses to the same amounts", () => {
  it.each(["decimal", "fraction"] as const)(
    "in %s mode",
    (mode) => {
      const failures: string[] = [];

      for (const { text, lang } of generateTexts()) {
        const line = parse(text);

        if (!line || RANGE_THEN_NUMBER.test(line.name)) continue;
        const stored: ParsedIngredient = {
          ingredientName: line.name,
          amount: line.amount,
          amountMax: line.amountMax,
          unit: line.unit,
          order: 0,
          systemUsed: "metric",
        };
        const [row] = seedIngredientRows(
          [stored],
          (unit, amount) => (unit ? formatUnit(unit, lang, units, amount) : ""),
          mode
        );
        const again = parse(row!.text);

        if (again?.amount !== line.amount || (again?.amountMax ?? null) !== line.amountMax) {
          failures.push(
            `${JSON.stringify(text)} -> ${JSON.stringify(line)} -> ${JSON.stringify(row!.text)} -> ${JSON.stringify(again)}`
          );
        }
      }
      expect(failures).toEqual([]);
    },
    30_000
  );
});
