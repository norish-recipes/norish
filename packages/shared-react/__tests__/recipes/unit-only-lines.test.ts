import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { LOCALE_CATALOG } from "@norish/i18n/locales";
import { recipeIngredientOf } from "@norish/shared/lib/ingredient-line";
import { createUnitFormatter } from "@norish/shared/lib/unit-localization";

import type { ParsedIngredient } from "../../src/recipes/recipe-editor";
import { parseIngredientRow, seedIngredientRows } from "../../src/recipes/recipe-editor-rows";

const units = defaultUnits as UnitsMap;
const locales = Object.keys(LOCALE_CATALOG);
const styles = ["written", "abbreviated"] as const;

/** The stored line's row as the editor writes it for `locale` in `style`, then edited to `edit`. */
function editRow(
  stored: ParsedIngredient,
  locale: string,
  style: (typeof styles)[number],
  edit: (text: string) => string
) {
  const { formatUnitOnly } = createUnitFormatter({ locale, units, unitStyle: style });
  const [row] = seedIngredientRows([stored], formatUnitOnly);

  return {
    text: row!.text,
    line: parseIngredientRow({ ...row!, text: edit(row!.text) }, 0, units, "metric", locale),
  };
}

// A stored line with a unit and no amount, as AI imports and the one-time upgrade write it.
const storedOf = (unit: string): ParsedIngredient =>
  recipeIngredientOf({ amount: null, unit, name: "parsley" }, "metric", 0);

// Every unit, language and unit style, edited outside the test's timer: a parse costs about 2 ms.
const failures = Object.keys(units).flatMap((unit) =>
  locales.flatMap((locale) =>
    styles.flatMap((style) => {
      const { text, line } = editRow(storedOf(unit), locale, style, (t) =>
        t.replace(/parsley$/, "flat parsley")
      );

      return line?.unit === unit && line.ingredientName === "flat parsley"
        ? []
        : [`${unit} ${locale} ${style}: ${JSON.stringify(text)} -> ${JSON.stringify(line)}`];
    })
  )
);

describe("an edited row whose stored line has a unit and no amount", () => {
  it("keeps the unit for every unit, language and unit style", () => {
    expect(failures).toEqual([]);
  });

  it("drops the unit when its word is deleted", () => {
    const { line } = editRow(storedOf("bunch"), "en", "written", () => "flat parsley");

    expect(line).toMatchObject({ unit: null, ingredientName: "flat parsley" });
  });

  it("drops the unit when its word becomes another unit's", () => {
    const { line } = editRow(storedOf("bunch"), "en", "written", () => "can parsley");

    expect(line).toMatchObject({ unit: null, ingredientName: "can parsley" });
  });

  it("leaves a row with a typed amount to the ordinary parse", () => {
    const { line } = editRow(storedOf("bunch"), "en", "written", (t) => `2 ${t}`);

    expect(line).toMatchObject({ amount: 2, unit: "bunch", ingredientName: "parsley" });
  });

  it("leaves a typed amount before an unknown stored unit to the ordinary parse", () => {
    const trays = recipeIngredientOf({ amount: null, unit: "Trays", name: "eggs" }, "metric", 0);
    const { line } = editRow(trays, "en", "written", () => "2 Trays eggs");

    expect(line).toMatchObject({ amount: 2, unit: null, ingredientName: "Trays eggs" });
  });

  it("keeps the unit in the row's own language when the reader's differs", () => {
    const { text, line } = editRow(storedOf("bunch"), "nl", "written", (t) => `${t} vers`);

    expect(text).toBe("bos parsley");
    expect(line).toMatchObject({ unit: "bunch", ingredientName: "parsley vers" });
  });
});

describe("an edited row whose stored line has an amount", () => {
  const stored = (amount: number, unit: string, name: string) =>
    recipeIngredientOf({ amount, unit, name }, "metric", 0);

  it.each([
    [2, "can", "beans", "can opener"],
    [100, "gram", "flour", "gram flour"],
  ])("reads amount-less text through the ordinary parse (%s %s %s)", (amount, unit, name, edit) => {
    const { line } = editRow(stored(amount, unit, name), "en", "written", () => edit);

    expect(line).toMatchObject({ amount: null, unit: null, ingredientName: edit });
  });
});
