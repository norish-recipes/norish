import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import {
  generateTexts,
  lineJson,
  parse,
  TYPED_ZERO,
} from "@norish/shared/__tests__/lib/generated-lines";
import { recipeIngredientOf } from "@norish/shared/lib/ingredient-line";
import { formatUnit } from "@norish/shared/lib/unit-localization";

import { seedIngredientRows } from "../recipe-editor-rows";

const units = defaultUnits as UnitsMap;
// Parsed once, outside the tests' timer: a parse costs about 2 ms and both modes read every line.
const texts = generateTexts().map((generated) => ({ ...generated, line: parse(generated.text) }));

describe("text seedIngredientRows writes parses to the same line", () => {
  it.each(["decimal", "fraction"] as const)("in %s mode", (mode) => {
    const failures: string[] = [];

    for (const { text, lang, line } of texts) {
      if (!line || TYPED_ZERO.test(text)) continue;
      const [row] = seedIngredientRows(
        [recipeIngredientOf(line, "metric", 0)],
        (unit, amount) => (unit ? formatUnit(unit, lang, units, amount) : ""),
        mode
      );
      const again = parse(row!.text);

      if (lineJson(again) !== lineJson(line)) {
        failures.push(
          `${JSON.stringify(text)} -> ${JSON.stringify(line)} -> ${JSON.stringify(row!.text)} -> ${JSON.stringify(again)}`
        );
      }
    }
    expect(failures).toEqual([]);
  });
});
