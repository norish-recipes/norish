import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { inferSystemUsed } from "@norish/shared/lib/determine-recipe-system";
import { libraryUnitWords, parseIngredientLines } from "@norish/shared/lib/ingredient-line";
import { normalizeUnit } from "@norish/shared/lib/unit-localization";

const units = defaultUnits as UnitsMap;

// The word sets the system was voted by before it voted by unit id, copied as they were.
const OLD_METRIC = [
  "g",
  "gram",
  "grams",
  "gr",
  "kg",
  "kilogram",
  "kilograms",
  "mg",
  "milligram",
  "milligrams",
  "ml",
  "milliliter",
  "milliliters",
  "millilitre",
  "millilitres",
  "cl",
  "centiliter",
  "centiliters",
  "dl",
  "deciliter",
  "deciliters",
  "l",
  "liter",
  "liters",
  "litre",
  "litres",
];
const OLD_US = [
  "cup",
  "cups",
  "pint",
  "pints",
  "quart",
  "quarts",
  "gallon",
  "gallons",
  "oz",
  "ounce",
  "ounces",
  "fl oz",
  "fluid ounce",
  "fluid ounces",
  "lb",
  "lbs",
  "pound",
  "pounds",
  "stick",
  "sticks",
];
const OLD_NEUTRAL = [
  "tsp",
  "teaspoon",
  "teaspoons",
  "tbsp",
  "tablespoon",
  "tablespoons",
  "pinch",
  "dash",
  "dashes",
  "drizzle",
  "handful",
  "clove",
  "cloves",
  "sprig",
  "sprigs",
  "package",
  "packages",
  "pack",
  "packs",
  "can",
  "cans",
  "jar",
  "jars",
  "bottle",
  "bottles",
  "piece",
  "pieces",
  "slice",
  "slices",
  "portion",
  "portions",
  "tl",
  "theelepel",
  "theelepels",
  "el",
  "eetlepel",
  "eetlepels",
  "esslöffel",
  "teelöffel",
  "prise",
  "prisen",
  "messerspitze",
  "messerspitzen",
  "handvoll",
  "schuss",
  "spritzer",
  "tropfen",
  "dose",
  "dosen",
  "packung",
  "packungen",
  "stück",
  "stücke",
  "scheibe",
  "scheiben",
  "zehe",
  "zehen",
];

/** The system one stored unit votes for, read through the vote: null when it decides nothing. */
const systemOfUnit = (unit: string | null) => {
  const fromMetric = inferSystemUsed([{ unit }], { defaultSystem: "metric" });

  return fromMetric === inferSystemUsed([{ unit }], { defaultSystem: "us" }) ? fromMetric : null;
};

/** A unit word as a path stores it: the map's id, else the word as written. */
const stored = (word: string) => normalizeUnit(word, units);

const cases = [
  ...OLD_METRIC.map((word) => [word, "metric"] as const),
  ...OLD_US.map((word) => [word, "us"] as const),
  ...OLD_NEUTRAL.map((word) => [word, null] as const),
];

describe("systemOfUnit", () => {
  it.each(cases)("'%s' still votes %s through its id", (word, system) => {
    expect(systemOfUnit(stored(word))).toBe(system);
    expect(systemOfUnit(stored(word[0]!.toUpperCase() + word.slice(1)))).toBe(system);
  });

  // The old sets voted whatever the map held, so a word an edited map lacks still does.
  it.each([...cases, ["fl. oz.", "us"] as const])(
    "'%s' votes %s with a map that lacks it",
    (word, system) => {
      expect(systemOfUnit(normalizeUnit(word, {}))).toBe(system);
      expect(systemOfUnit(normalizeUnit(word[0]!.toUpperCase() + word.slice(1), {}))).toBe(system);
    }
  );

  // The parser's own words for the units its id voted with ("qt" was "quart").
  const libraryWords = libraryUnitWords().flatMap(([id, word]) => {
    const system = systemOfUnit(id);

    return system ? [[word, system] as const] : [];
  });

  it.each(libraryWords)("the parser's '%s' votes %s", (word, system) => {
    expect(systemOfUnit(stored(word))).toBe(system);
  });

  it("gives no vote for no unit, or a word nothing knows", () => {
    expect(systemOfUnit(null)).toBeNull();
    expect(systemOfUnit("")).toBeNull();
    expect(systemOfUnit("constructor")).toBeNull();
    expect(systemOfUnit("m.")).toBeNull();
  });
});

describe("inferSystemUsed", () => {
  const systemOf = (lines: string[]) => inferSystemUsed(parseIngredientLines(lines, units));

  it("reads the system most lines' units vote for", () => {
    expect(systemOf(["2 cups flour", "1 lb butter", "1 tsp salt"])).toBe("us");
    expect(systemOf(["200 g Mehl", "2 EL Öl", "1 l Milch"])).toBe("metric");
    expect(systemOf(["2 qt stock", "1 pt cream"])).toBe("us");
    expect(systemOf(["2 fl. oz. bourbon"])).toBe("us");
  });

  it("falls back to metric with no votes, and to the tie-breaker on a split", () => {
    expect(systemOf(["3 eggs", "1 tsp salt"])).toBe("metric");
    expect(systemOf(["1 cup milk", "100 g sugar"])).toBe("metric");
    expect(inferSystemUsed([{ unit: "cup" }, { unit: "gram" }], { tieBreaker: "us" })).toBe("us");
  });
});
