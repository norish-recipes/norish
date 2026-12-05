import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { generateTexts, parse, TYPED_ZERO } from "@norish/shared/__tests__/lib/generated-lines";
import { parseIngredientLine, recipeIngredientOf } from "@norish/shared/lib/ingredient-line";
import { formatUnit } from "@norish/shared/lib/unit-localization";

import { seedIngredientRows } from "../../src/recipes/recipe-editor-rows";

const units = defaultUnits as UnitsMap;
const MODES = ["decimal", "fraction"] as const;
const MARKS = [undefined, ",", "."] as const;
const marked = new Map<string, ReturnType<typeof parse>>();
const parseWith = (text: string, mark: (typeof MARKS)[number]) => {
  const key = `${mark ?? " "}${text}`;

  return mark
    ? (marked.get(key) ?? marked.set(key, parseIngredientLine(text, units, mark)).get(key)!)
    : parse(text);
};
const json = (line: { amount: unknown; amountMax: unknown; unit: unknown; name: unknown } | null) =>
  line && JSON.stringify([line.amount, line.amountMax, line.unit, line.name]);
// Written and parsed once, outside the tests' timer: a parse costs about 2 ms.
const failuresByMode = Object.fromEntries(
  MODES.map((mode) => {
    const failures: string[] = [];

    for (const { text, lang } of generateTexts()) {
      const line = parse(text);

      // A typed zero ("0 EL Öl") keeps today's reading, which no editor text writes back.
      if (!line || TYPED_ZERO.test(text)) continue;
      const [row] = seedIngredientRows(
        [recipeIngredientOf(line, "metric", 0)],
        (unit, amount) => (unit ? formatUnit(unit, lang, units, amount) : ""),
        mode
      );

      for (const mark of MARKS) {
        const again = parseWith(row!.text, mark);

        if (json(again) !== json(line)) {
          failures.push(
            `${mark} ${JSON.stringify(text)} -> ${JSON.stringify(line)} -> ${JSON.stringify(row!.text)} -> ${JSON.stringify(again)}`
          );
        }
      }
    }

    return [mode, failures];
  })
);

describe("text seedIngredientRows writes parses to the same line, with either mark", () => {
  it.each(MODES)("in %s mode", (mode) => {
    expect(failuresByMode[mode]).toEqual([]);
  });
});
