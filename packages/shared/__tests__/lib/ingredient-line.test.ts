import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { IngredientLine } from "@norish/shared/lib/ingredient-line";
import defaultUnits from "@norish/config/units.default.json";
import {
  fromOlderRelease,
  libraryUnitWords,
  parseEditedGroceryLine,
  parseGroceryLine,
  parseIngredientLine,
  parseIngredientLines,
  storedUnit,
  unitFromOlderRelease,
  withSizeInName,
} from "@norish/shared/lib/ingredient-line";

import { GOLDEN_LINES } from "./golden-lines";

const units = defaultUnits as UnitsMap;

type StoredLine = Parameters<typeof fromOlderRelease>[0];

/** The parser's own size units' spellings, which are never a unit. */
const SIZE_WORDS = [
  "large",
  "lg",
  "lg.",
  "medium",
  "md",
  "md.",
  "med",
  "med.",
  "small",
  "sm",
  "sm.",
];

/** The default map with a unit of its own spelled "large" and "lg". */
const withLarge: UnitsMap = {
  ...units,
  big: {
    short: [{ locale: "en", name: "large" }],
    plural: [{ locale: "en", name: "large" }],
    alternates: ["lg"],
  },
};

describe("parseIngredientLine, golden lines", () => {
  it.each(GOLDEN_LINES)("$lang: $text", ({ text, line }) => {
    expect(parseIngredientLine(text, units)).toEqual(line);
  });
});

describe("parseGroceryLine, golden lines", () => {
  // A grocery has one amount: a range buys its upper one.
  const asGrocery = ({ amountMax, ...line }: IngredientLine) => ({
    ...line,
    amount: amountMax ?? line.amount,
  });

  it.each(GOLDEN_LINES)("$lang: $text", ({ text, line, grocery }) => {
    expect(parseGroceryLine(text, units)).toEqual(asGrocery({ ...line, ...grocery }));
  });
});

describe("parseEditedGroceryLine", () => {
  const trays = { unit: "Trays", name: "eggs" };

  // A unit the map doesn't know stays the line's while the text still opens with it.
  it.each([
    ["3 Trays eggs", trays, { amount: 3, unit: "Trays", name: "eggs" }],
    ["3 trays eggs", trays, { amount: 3, unit: "Trays", name: "eggs" }],
    ["3 Trays", trays, { amount: 3, unit: "Trays", name: "eggs" }],
    ["2 Trays brown eggs", trays, { amount: 2, unit: "Trays", name: "brown eggs" }],
    ["3 Traysful eggs", trays, { amount: 3, unit: null, name: "Traysful eggs" }],
    ["3 Trays eggs", { unit: "Tray", name: "eggs" }, { amount: 3, unit: null, name: "Trays eggs" }],
    ["2 candy", { unit: "can", name: "beans" }, { amount: 2, unit: null, name: "candy" }],
    [
      "3 pkg(s) rice",
      { unit: "pkg(s)", name: "rice" },
      { amount: 3, unit: "pkg(s)", name: "rice" },
    ],
    ["3 c.a oil", { unit: "c.a.", name: "oil" }, { amount: 3, unit: "c.a.", name: "oil" }],
    ["3 c.a. oil", { unit: "c.a", name: "oil" }, { amount: 3, unit: "c.a", name: "oil" }],
    [
      "3 big  trays eggs",
      { unit: "big trays", name: "eggs" },
      { amount: 3, unit: "big trays", name: "eggs" },
    ],
    [
      "3 big  trays",
      { unit: "big trays", name: "eggs" },
      { amount: 3, unit: "big trays", name: "eggs" },
    ],
    ["3 Crates eggs", trays, { amount: 3, unit: null, name: "Crates eggs" }],
    ["3 packs eggs", trays, { amount: 3, unit: "pack", name: "eggs" }],
    ["3 Trays eggs", { unit: "gram", name: "eggs" }, { amount: 3, unit: null, name: "Trays eggs" }],
    ["EL Öl", { unit: "EL", name: "Öl" }, { amount: null, unit: "tablespoon", name: "Öl" }],
    [
      "lbs potatoes",
      { unit: "lbs", name: "potatoes" },
      { amount: null, unit: "pound", name: "potatoes" },
    ],
    ["3 Trays eggs", { unit: "", name: "eggs" }, { amount: 3, unit: null, name: "Trays eggs" }],
    ["3 Trays eggs", { unit: null, name: "eggs" }, { amount: 3, unit: null, name: "Trays eggs" }],
    ["3 Trays eggs", undefined, { amount: 3, unit: null, name: "Trays eggs" }],
    // The plain parse; the zero rule lives in editedIngredientOf only.
    ["0 Trays", trays, { amount: null, unit: null, name: "0 Trays" }],
    ["3", { unit: "", name: "eggs" }, { amount: null, unit: null, name: "3" }],
    ["eggs", { unit: "", name: "eggs" }, { amount: null, unit: null, name: "eggs" }],
    ["3", { unit: null, name: "eggs" }, { amount: null, unit: null, name: "3" }],
    ["eggs", { unit: null, name: "eggs" }, { amount: null, unit: null, name: "eggs" }],
  ])("reads %j on the line %j", (text, line, expected) => {
    expect(parseEditedGroceryLine(text, line, units)).toEqual(expected);
  });

  // A unit written as the row's id or any spelling of it stays the row's: an older client seeds
  // its field with the stored id ("tablespoon Öl"), as does an edit opened before the units load.
  const oil = { unit: "tablespoon", name: "Öl" };
  const salt = { unit: "fluid_ounce", name: "Salz" };
  const sugar = { unit: "heaping_tablespoon", name: "Zucker" };

  it.each([
    ["tablespoon Öl", oil, { amount: null, unit: "tablespoon", name: "Öl" }],
    ["2 tablespoon Öl", oil, { amount: 2, unit: "tablespoon", name: "Öl" }],
    ["tablespoon", oil, { amount: null, unit: "tablespoon", name: "Öl" }],
    ["fluid_ounce Salz", salt, { amount: null, unit: "fluid_ounce", name: "Salz" }],
    ["2 fluid_ounce Salz", salt, { amount: 2, unit: "fluid_ounce", name: "Salz" }],
    [
      "heaping_tablespoon Zucker",
      sugar,
      { amount: null, unit: "heaping_tablespoon", name: "Zucker" },
    ],
    [
      "2 heaping_tablespoon Zucker",
      sugar,
      { amount: 2, unit: "heaping_tablespoon", name: "Zucker" },
    ],
    ["can beans", { unit: "can", name: "beans" }, { amount: null, unit: "can", name: "beans" }],
    ["2 can beans", { unit: "can", name: "beans" }, { amount: 2, unit: "can", name: "beans" }],
    ["EL Öl", oil, { amount: null, unit: "tablespoon", name: "Öl" }],
    ["2 EL Öl", oil, { amount: 2, unit: "tablespoon", name: "Öl" }],
    ["el öl", oil, { amount: null, unit: "tablespoon", name: "öl" }],
    ["Trays eggs", { unit: "Trays", name: "eggs" }, { amount: null, unit: "Trays", name: "eggs" }],
    ["3 Trays eggs", { unit: "Trays", name: "eggs" }, { amount: 3, unit: "Trays", name: "eggs" }],
    // Another unit at the front: the plain parse stands.
    ["Tasse Öl", oil, { amount: null, unit: null, name: "Tasse Öl" }],
    ["cup Öl", oil, { amount: null, unit: null, name: "cup Öl" }],
    ["EL gehäuft Zucker", oil, { amount: null, unit: null, name: "EL gehäuft Zucker" }],
    [
      "fluid_ounce Salz",
      { unit: "ounce", name: "Salz" },
      { amount: null, unit: null, name: "fluid_ounce Salz" },
    ],
    ["2 Tasse Öl", oil, { amount: 2, unit: "cup", name: "Öl" }],
  ])("keeps the row's unit in %j on the line %j", (text, line, expected) => {
    expect(parseEditedGroceryLine(text, line, units)).toEqual(expected);
  });

  it("buys a range's upper amount", () => {
    expect(parseEditedGroceryLine("1-2 EL Öl", oil, units)).toEqual({
      amount: 2,
      unit: "tablespoon",
      name: "Öl",
    });
  });
});

describe("storedUnit", () => {
  const mapWords = Object.entries(units).flatMap(([id, unit]) => [
    id,
    ...(unit.short ?? []).map((form) => form.name),
    ...(unit.plural ?? []).map((form) => form.name),
    ...(unit.alternates ?? []),
  ]);
  const words = [...new Set([...libraryUnitWords().map(([, word]) => word), ...mapWords])];

  it("gives a bare word the unit a parsed line with that word gets, a size word none", () => {
    const parsed = parseIngredientLines(
      words.map((word) => `1 ${word} x`),
      units
    );
    const differing = words.filter((word, index) =>
      SIZE_WORDS.includes(word.toLowerCase())
        ? parsed[index]?.unit != null || parsed[index]?.name !== `${word} x`
        : storedUnit(word, units) !== parsed[index]?.unit
    );

    expect(words.length).toBeGreaterThan(1000);
    expect(differing).toEqual([]);
  });

  it("keeps the parser's id where the map has it, and an unknown word as written", () => {
    expect(storedUnit("lbs", units)).toBe("pound");
    expect(storedUnit("EL", units)).toBe("tablespoon");
    expect(storedUnit("Trays", units)).toBe("Trays");
    expect(storedUnit("", units)).toBeNull();
    expect(storedUnit("T", {})).toBe("T");
  });
});

describe("parseIngredientLines", () => {
  it("parses every line of a list in order", () => {
    expect(
      parseIngredientLines(
        GOLDEN_LINES.map(({ text }) => text),
        units
      )
    ).toEqual(GOLDEN_LINES.map(({ line }) => line));
  });

  it("lets the units map's own words beat the parser's built-in spellings", () => {
    const clove = units.clove!;
    const adminUnits = {
      ...units,
      clove: { ...clove, alternates: [...(clove.alternates ?? []), "c"] },
    };

    expect(parseIngredientLine("1 c. garlic", adminUnits)?.unit).toBe("clove");
    expect(parseIngredientLine("1 c. oil", units)?.unit).toBe("cup");
  });

  it("drops blank lines and splits on line breaks", () => {
    expect(parseIngredientLines(["1 cup milk", "", "2 eggs\n3 tbsp oil"], units)).toEqual([
      { amount: 1, amountMax: null, unit: "cup", name: "milk" },
      { amount: 2, amountMax: null, unit: null, name: "eggs" },
      { amount: 3, amountMax: null, unit: "tablespoon", name: "oil" },
    ]);
  });

  it("reads a '.' before a digit as a list marker only where the list carries markers", () => {
    const names = (lines: string[]) =>
      parseIngredientLines(lines, units).map(({ amount, name }) => [amount, name]);

    expect(names(["•2 uova", ".80 g di Pecorino"])).toEqual([
      [2, "uova"],
      [80, "di Pecorino"],
    ]);
    expect(names([".80 g di Pecorino"])[0]?.[0]).toBe(0.8);
  });

  it("keeps a word the units map doesn't know as written", () => {
    expect(parseIngredientLine("2 fl oz bourbon", {})).toMatchObject({ unit: "fl oz" });
  });

  it("gives null for a blank line", () => {
    expect(parseIngredientLine("  ", units)).toBeNull();
  });

  it.each([
    ["1 lt brown sugar", "lt brown sugar"],
    ["1 LT sour cream", "LT sour cream"],
    ["1 Lt. Dan's shrimp", "Lt. Dan's shrimp"],
    ["1 lt. Rezept Eier", "lt. Rezept Eier"],
  ])('keeps "%s" unitless rather than reading "lt" as liter', (text, name) => {
    expect(parseIngredientLine(text, units)).toEqual({
      amount: 1,
      amountMax: null,
      unit: null,
      name,
    });
  });
});

describe("a multiplier sign after the amount", () => {
  it.each([
    ["2x eggs", 2, "eggs"],
    ["2 x eggs", 2, "eggs"],
    ["2 X eggs", 2, "eggs"],
    ["2× eggs", 2, "eggs"],
    ["2 × eggs", 2, "eggs"],
    ["2× S eggs", 2, "S eggs"],
    ["2 x T-bone steaks", 2, "T-bone steaks"],
    // A size is no unit, so nothing is read behind the sign.
    ["1 X Large egg", 1, "Large egg"],
    ["2 x large eggs", 2, "large eggs"],
  ])("drops it from %j", (text, amount, name) => {
    expect(parseIngredientLine(text, units)).toEqual({ amount, amountMax: null, unit: null, name });
    expect(parseGroceryLine(text, units)).toEqual({ amount, unit: null, name });
  });

  it.each([
    ["2x 400 g tins tomatoes", "x 400 g tins tomatoes"],
    ["2 x 400 g tins tomatoes", "x 400 g tins tomatoes"],
    ["2 × 1 l milk", "× 1 l milk"],
  ])("keeps it before a digit: %j", (text, name) => {
    expect(parseIngredientLine(text, units)).toEqual({
      amount: 2,
      amountMax: null,
      unit: null,
      name,
    });
    expect(parseGroceryLine(text, units)).toEqual({ amount: 2, unit: null, name });
  });

  it("keeps it before a digit after a range", () => {
    expect(parseIngredientLine("2-3 x 400 g tins", units)).toEqual({
      amount: 2,
      amountMax: 3,
      unit: null,
      name: "x 400 g tins",
    });
  });

  it("drops it after a range", () => {
    expect(parseIngredientLine("2-3x eggs", units)).toEqual({
      amount: 2,
      amountMax: 3,
      unit: null,
      name: "eggs",
    });
  });

  it("drops it after a range written with a word", () => {
    expect(parseIngredientLine("1 bis 2 × éclair", units)).toEqual({
      amount: 1,
      amountMax: 2,
      unit: null,
      name: "éclair",
    });
  });

  it.each([
    ["2 x à 200 g Schokolade", 2, "x à 200 g Schokolade"],
    ["2x à 400 g Tomaten", 2, "x à 400 g Tomaten"],
    ["2 x a 200 g tomate", 2, "x a 200 g tomate"],
    ["2 × bis 3 Eier", 2, "× bis 3 Eier"],
    ["0 x g Mehl", null, "0 x g Mehl"],
    ["00 x eggs", null, "00 x eggs"],
    ["0,0 × eggs", null, "0,0 × eggs"],
  ])("keeps it before a range word and after a zero: %j", (text, amount, name) => {
    expect(parseIngredientLine(text, units)).toEqual({ amount, amountMax: null, unit: null, name });
    expect(parseGroceryLine(text, units)).toEqual({ amount, unit: null, name });
  });

  it.each([
    ["2 x EL Öl", 2, "x EL Öl"],
    ["2x tbsp sugar", 2, "x tbsp sugar"],
    ["2 × Dose Tomaten", 2, "× Dose Tomaten"],
    ["2 x g Mehl", 2, "x g Mehl"],
    ["3 x l Wasser", 3, "x l Wasser"],
    ["2 x c. flour", 2, "x c. flour"],
    ["2 x c. à s. huile", 2, "x c. à s. huile"],
    ["2 x c. s. huile", 2, "x c. s. huile"],
    ["1 x c. c. sel", 1, "x c. c. sel"],
    ["2 x c. de café sucre", 2, "x c. de café sucre"],
    ["2 x Liter Wasser", 2, "x Liter Wasser"],
    ["2,500 × ml Wasser", 2.5, "× ml Wasser"],
    ["2 x L eggs", 2, "x L eggs"],
    ["2 x M Eier", 2, "x M Eier"],
  ])("keeps it where a unit would be read behind it: %j", (text, amount, name) => {
    expect(parseIngredientLine(text, units)).toEqual({ amount, amountMax: null, unit: null, name });
    expect(parseGroceryLine(text, units)).toEqual({ amount, unit: null, name });
  });

  it.each([
    ["2 x L, eggs", null, "x L, eggs"],
    ["2 x L. eggs", null, "x L. eggs"],
    ["2 x M, Eier", null, "x M, Eier"],
    ["2 x L)", null, "x L)"],
    ["1-2 x L)", 2, "x L)"],
  ])("keeps it before a capital a unit spells: %j", (text, amountMax, name) => {
    expect(parseIngredientLine(text, units)).toEqual({
      amount: text.startsWith("1-") ? 1 : 2,
      amountMax,
      unit: null,
      name,
    });
  });

  it("keeps the amount where taking the sign out would lose it", () => {
    expect(parseIngredientLine("2 x g)", units)).toMatchObject({ amount: 2, amountMax: null });
  });

  it("drops it before a bracket", () => {
    expect(parseIngredientLine("2 x (400 g) tins tomatoes", units)).toEqual({
      amount: 2,
      amountMax: null,
      unit: null,
      name: "(400 g) tins tomatoes",
    });
  });

  it.each([
    ["2 xl eggs", "xl eggs"],
    ["2 x-large eggs", "x-large eggs"],
    ["1 xylitol", "xylitol"],
    ["2 XO sauce", "XO sauce"],
    ["2 x #1 beans", "x #1 beans"],
  ])("keeps a word that starts with x: %j", (text, name) => {
    expect(parseIngredientLine(text, units)?.name).toBe(name);
  });

  it("keeps it where the map spells a unit x", () => {
    const withX: UnitsMap = {
      ...units,
      piece: { ...units.piece!, alternates: [...units.piece!.alternates, "x"] },
    };

    expect(parseIngredientLine("2 x eggs", withX)).toMatchObject({ unit: "piece", name: "eggs" });
    expect(parseIngredientLine("2 x x eggs", withX)).toMatchObject({
      unit: "piece",
      name: "x eggs",
    });
  });
});

describe("three amounts joined by range words", () => {
  it.each([
    ["1 or 2 or 3 EL Öl", "or 2 or 3 EL Öl"],
    ["1 to 2 to 3 EL Öl", "to 2 to 3 EL Öl"],
    ["1 bis 2 bis 3 EL Öl", "bis 2 bis 3 EL Öl"],
  ])("keeps every word of %j", (text, name) => {
    expect(parseIngredientLine(text, units)).toEqual({
      amount: 1,
      amountMax: null,
      unit: null,
      name,
    });
    expect(parseGroceryLine(text, units)).toEqual({ amount: 1, unit: null, name });
  });
});

describe("a thousands separator", () => {
  it.each([
    ["1,000 g flour", 1000, null, "gram"],
    ["1,250 ml Wasser", 1250, null, "milliliter"],
    ["2,500 mg salt", 2500, null, "milligram"],
    ["1,000g flour", 1000, null, "gram"],
    ["1,000-1,500 g flour", 1000, 1500, "gram"],
    ["1,000 bis 1,500 g Mehl", 1000, 1500, "gram"],
  ])("reads %j as thousands in a metric unit", (text, amount, amountMax, unit) => {
    expect(parseIngredientLine(text, units)).toMatchObject({ amount, amountMax, unit });
  });

  it.each([
    ["1,250 kg Mehl", 1.25, null, "kilogram"],
    ["1,000 eggs", 1, null, null],
    ["0,125 l Milch", 0.125, null, "liter"],
    ["1,25 g Salz", 1.25, null, "gram"],
    ["1.000 g Mehl", 1, null, "gram"],
    ["1.125 g saffron", 1.125, null, "gram"],
    ["887.054 ml water", 887.054, null, "milliliter"],
    ["887,054-1277 ml water", 887.054, 1277, "milliliter"],
    ["1,000 bis 2 g flour", 1, 2, "gram"],
    ["0,500-1,000 g saffron", 0.5, 1, "gram"],
  ])("leaves %j a decimal", (text, amount, amountMax, unit) => {
    expect(parseIngredientLine(text, units)).toMatchObject({ amount, amountMax, unit });
  });

  it.each(["1,0000 g Salz", "1,000.5 g Salz", "1,000,000 g Salz", "1/1,000 g flour"])(
    "never reads %j as a thousand",
    (text) => {
      expect(parseIngredientLine(text, units)?.amount).toBeLessThan(1000);
    }
  );
});

describe("a comma-decimal list", () => {
  /** `text` read in a list that shows a comma decimal and nothing else. */
  const inCommaList = (text: string) => parseIngredientLines(["0,5 l Milch", text], units)[1];
  const flour = (lines: string[]) =>
    parseIngredientLines([...lines, "1.000 g Mehl"], units).at(-1)?.amount;

  it.each([
    [["1,5 kg Mehl"], 1000],
    [["0,125 l Milch"], 1000],
    [["1-1,5 kg Mehl"], 1000],
    [["1 bis 0,5 l Milch"], 1000],
    [["• 0,5 l Milch"], 1000],
    [["2 EL Öl", "0,25 l Sahne"], 1000],
    [[], 1],
    [["1,000 g flour"], 1],
    [["1/2 cup flour", "1 1/2 cups milk", "½ tsp salt", "1½ cups sugar"], 1],
    [["1:2 rice to water"], 1],
    [["1,5,2 g Mehl"], 1],
    [["1,5/2 g Mehl"], 1],
    [["Mehl Type 1,5"], 1],
    [["Salz (0,5 TL)"], 1],
    [["# Für 2,5 Portionen"], 1],
    [["Für 2,5 Portionen:"], 1],
    [["0,5 l Milch", "1.5 TL Salz"], 1],
    [["0,5 l Milch", "1.30 h ruhen lassen"], 1],
    [["0,5 l Milch", "3.5% Milch"], 1],
    [["0,5 l Milch", "25.12 Datum"], 1],
    [["0,5 l Milch", "2.5cm Ingwer"], 1],
    [["0,5 l Milch", "0.125 l Sahne"], 1],
    [["0,5 l Milch", "1-1.5 kg Mehl"], 1],
    [["0,5 l Milch", "1/2-1.5 cups milk"], 1],
    [["0,5 l Milch", "½-1.5 kg Mehl"], 1],
    [["0,5 l Milch", "1 1/2 - 2.25 cups milk"], 1],
    [["0,5 l Milch", "1,000.5 g Salz"], 1],
    [["0,5 l Milch", ".5 l Sahne"], 1],
  ])("beside %j, reads 1.000 g as %j", (lines, amount) => {
    expect(flour(lines)).toBe(amount);
  });

  it("reads the user stories", () => {
    const first = (lines: string[]) => parseIngredientLines(lines, units)[0];
    const line = (amount: number, unit: string, name: string) => ({
      amount,
      amountMax: null,
      unit,
      name,
    });

    expect(first(["1.000 g Mehl", "0,5 l Milch"])).toEqual(line(1000, "gram", "Mehl"));
    expect(first(["1,125 kg Mehl", "0,5 l Milch"])).toEqual(line(1.125, "kilogram", "Mehl"));
    expect(first(["1.000 g Mehl", "2 EL Öl"])).toEqual(line(1, "gram", "Mehl"));
    expect(parseIngredientLines(["0,5 l Milch", "1.5 TL Salz", "1.000 g Mehl"], units)[2]).toEqual(
      line(1, "gram", "Mehl")
    );
  });

  it.each([
    ["1.000 EL Öl", 1000],
    ["1.250 Eier", 1250],
    ["1.000 × M Eier", 1000],
    ["1.000 x M Eier", 1000],
    ["1.000 (bio) Eier", 1000],
    ["1,125 g Mehl", 1.125],
    ["1,250 kg Kartoffeln", 1.25],
    ["1.125 g Safran", 1.125],
    ["236.588 ml Wasser", 236.588],
  ])("reads %j as %j", (text, amount) => {
    expect(inCommaList(text)?.amount).toBe(amount);
  });

  it("reads every line as alone where a dot decimal stands anywhere in a line", () => {
    for (const lines of [
      ["1/2-1.5 cups milk", "1,5 tsp salt", "1,000 g flour"],
      ["½-1.5 kg Mehl", "0,5 l Milch", "1.000 g Zucker"],
      ["½ bis 1.5 kg Mehl", "0,5 l Milch", "1.000 g Zucker"],
      ["1 1/2 to 2.25 cups flour", "1,5 kg Mehl", "1.500 g Zucker"],
      ["0,5 l Milch", "Mehl Type 1.05", "1.000 g Zucker"],
      ["0,5 l Milch", "Salz (0.5 TL)", "1.000 g Zucker"],
      ["# Für 2.5 Portionen", "0,5 l Milch", "1.000 g Zucker"],
      ["0,5 l Milch", "Hefe .5 Würfel", "1.000 g Zucker"],
      ["1,5 eggs", "1.000 g flour", "1.125 eggs"],
      ["0,5 l Milch", "1.000 g Mehl", "Mehl Type 1.2345"],
      ["0,5 l Milch", "1234.500 g Zucker", "1.000 g Mehl"],
    ]) {
      expect(parseIngredientLines(lines, units)).toEqual(
        lines.map((line) => parseIngredientLine(line, units))
      );
    }
  });

  it("still reads a comma-decimal list beside another dot thousand", () => {
    expect(
      parseIngredientLines(["0,5 l Milch", "1.000 g Mehl", "1.250 ml Wasser"], units).map(
        (line) => line.amount
      )
    ).toEqual([0.5, 1000, 1250]);
  });

  it("still reads a comma-decimal list beside a numbered line", () => {
    expect(parseIngredientLines(["1. Teig", "0,5 l Milch", "1.000 g Zucker"], units)[2]).toEqual({
      amount: 1000,
      amountMax: null,
      unit: "gram",
      name: "Zucker",
    });
  });

  it("reads a dot-decimal list's comma thousand as today", () => {
    expect(parseIngredientLines(["1,250 kg potatoes", "1.5 tsp salt"], units)[0]).toEqual(
      parseIngredientLine("1,250 kg potatoes", units)
    );
  });

  it.each(["1/1,000 g flour", "1,000.5 g Salz", "1.000,5 g Salz", "1,000,000 g Salz", "1,0000 g"])(
    "reads %j as it does alone",
    (text) => {
      expect(inCommaList(text)).toEqual(parseIngredientLine(text, units));
    }
  );

  it.each([
    ["500-1,000 g flour", 500, 1000],
    ["1,000-1,500 g flour", 1000, 1500],
    ["0,500-1,000 g saffron", 0.5, 1],
    ["1-1,500 g Mehl", 1, 1.5],
    ["1,000-2 g Mehl", 1, 2],
  ])("reads %j alone as %j to %j", (text, amount, amountMax) => {
    expect(parseIngredientLine(text, units)).toMatchObject({ amount, amountMax });
  });

  it.each([
    ["1.000-1.500 g Mehl", 1000, 1500],
    ["500-1.000 g Mehl", 500, 1000],
    ["1,500-2 kg Mehl", 1.5, 2],
  ])("reads %j as %j to %j", (text, amount, amountMax) => {
    expect(inCommaList(text)).toMatchObject({ amount, amountMax });
  });

  it.each([
    ["2-1 EL Öl", 2, "tablespoon", "Öl"],
    ["2.000-1.000 g Mehl", 2000, "gram", "Mehl"],
    ["1.250–½ cups Salz", 1250, "cup", "Salz"],
  ])("reads falling %j as one amount", (text, amount, unit, name) => {
    expect(inCommaList(text)).toEqual({ amount, amountMax: null, unit, name });
  });

  it.each([
    ["2-1 EL Öl", 2, "tablespoon", "Öl"],
    ["1,500-1,000 g Mehl", 1.5, "gram", "Mehl"],
  ])("reads falling %j alone as one amount", (text, amount, unit, name) => {
    expect(parseIngredientLine(text, units)).toEqual({ amount, amountMax: null, unit, name });
  });
});

describe("French spoon spellings", () => {
  it.each([
    ["2 c. à s. huile", "tablespoon"],
    ["2 c. à s huile", "tablespoon"],
    ["2 c.à.s. huile", "tablespoon"],
    ["2 c.à.s huile", "tablespoon"],
    ["2 c. à soupe huile", "tablespoon"],
    ["2 cuil. à soupe huile", "tablespoon"],
    ["1 cuillerée à soupe huile", "tablespoon"],
    ["2 cuillerées à soupe huile", "tablespoon"],
    ["1 c. à c. sel", "teaspoon"],
    ["1 c. à c sel", "teaspoon"],
    ["1 c.à.c. sel", "teaspoon"],
    ["1 c.à.c sel", "teaspoon"],
    ["1 c. à café sel", "teaspoon"],
    ["1 cuil. à café sel", "teaspoon"],
    ["1 cuillerée à café sel", "teaspoon"],
    ["2 cuillerées à café sel", "teaspoon"],
  ])("reads %j as a spoon", (text, unit) => {
    expect(parseIngredientLine(text, units)).toMatchObject({ unit, name: text.split(" ").at(-1) });
  });

  it("keeps the food's own article, as the full spelling does", () => {
    expect(parseIngredientLine("2 c. à soupe d'huile", units)).toMatchObject({
      unit: "tablespoon",
      name: "d'huile",
    });
    expect(parseIngredientLine("1 c. à café de sel", units)).toMatchObject({
      unit: "teaspoon",
      name: "de sel",
    });
  });

  it("reads c. de café as a cup of coffee, in the upgrade too", () => {
    expect(parseIngredientLine("1 c. de café noir", units)).toEqual({
      amount: 1,
      amountMax: null,
      unit: "cup",
      name: "de café noir",
    });
    expect(parseIngredientLine("1 c. de café", units)).toMatchObject({
      unit: "cup",
      name: "de café",
    });
    expect(fromOlderRelease({ amount: 1, unit: null, name: "c. de café noir" }, units)).toEqual({
      amount: 1,
      amountMax: null,
      unit: "cup",
      name: "de café noir",
    });
  });

  it("still reads c. as a cup and c. de sopa as a tablespoon", () => {
    expect(parseIngredientLine("2 c. flour", units)).toMatchObject({ unit: "cup", name: "flour" });
    expect(parseIngredientLine("2 c flour", units)).toMatchObject({ unit: "cup", name: "flour" });
    expect(parseIngredientLine("2 c. de sopa azeite", units)).toMatchObject({
      unit: "tablespoon",
      name: "azeite",
    });
  });
});

describe("fromOlderRelease", () => {
  const stored = (amount: number | null, unit: string | null, name: string): StoredLine => ({
    amount,
    amountMax: null,
    unit,
    name,
  });

  it.each([
    [
      "EL Austernsauce",
      stored(1, null, "EL Austernsauce"),
      stored(1, "tablespoon", "Austernsauce"),
    ],
    [
      "GR CHERRYTOMATEN",
      stored(150, null, "GR CHERRYTOMATEN"),
      stored(150, "gram", "CHERRYTOMATEN"),
    ],
    [
      "a shop spelling of the map's unit",
      stored(1, null, "ltr Milch"),
      stored(1, "liter", "Milch"),
    ],
    ['one "of"', stored(1, null, "can of chickpeas"), stored(1, "can", "chickpeas")],
    ["n. B. Salz", stored(null, null, "n. B. Salz"), stored(null, "to_taste", "Salz")],
    [
      "Messerspitze Muskat",
      stored(null, null, "Messerspitze Muskat"),
      stored(null, "knife_tip", "Muskat"),
    ],
    [
      'a vague unit and one "of"',
      stored(null, null, "handful of spinach"),
      stored(null, "handful", "spinach"),
    ],
    ["el", stored(2, "el", "Öl"), stored(2, "tablespoon", "Öl")],
    ["plak", stored(2, "plak", "kaas"), stored(2, "slice", "kaas")],
    [
      "EL Öl (0,5 l) keeps its comma",
      stored(1, null, "EL Öl (0,5 l)"),
      stored(1, "tablespoon", "Öl (0,5 l)"),
    ],
  ])("rewrites %s", (_case, line, expected) => {
    expect(fromOlderRelease(line, units)).toEqual(expected);
  });

  it("takes back a range's upper amount: -2 EL Öl", () => {
    expect(fromOlderRelease(stored(1, null, "-2 EL Öl"), units)).toEqual({
      amount: 1,
      amountMax: 2,
      unit: "tablespoon",
      name: "Öl",
    });
  });

  it.each([
    ["a numbered heading", stored(null, null, "# 1. Für den Teig")],
    ["a numbered heading read as an amount", stored(1, null, ". Für den Teig:")],
    ["Weizenmehl Type 405", stored(500, null, "Weizenmehl Type 405")],
    ["2% milk", stored(1, null, "2% milk")],
    ["m.-große Knoblauchzehe(n)", stored(2, null, "m.-große Knoblauchzehe(n)")],
    ["tbsp Olivenöl with no amount", stored(null, null, "tbsp Olivenöl")],
    ["a line break", stored(1, null, "EL Öl\nund mehr")],
    ["a unit the map can't place", stored(2, "Trays", "eggs")],
    ["an amount alone", stored(1, null, "EL")],
    ["a fraction the amount would lose: /2", stored(1, null, "/2 TL Salz")],
    ["a fraction the amount would lose: 1/2", stored(1, null, "1/2 TL Salz")],
    ["a fraction the amount would lose: ½", stored(1, null, "½ TL Salz")],
    ["a reversed range", stored(2, null, "-1 EL Öl")],
    ["words between unit and food", stored(2, null, "cloves, whole")],
    ["a food that is only punctuation", stored(1, null, "g .")],
    ["a bare multi-word unit", stored(1, null, "c. de chá")],
    ["a first word the parse didn't read as the unit: el", stored(1, null, "el gehäuft")],
    ["a first word the parse didn't read as the unit: gr.", stored(1, null, "gr. Tasse")],
    ["a vague line that opens with a number", stored(null, null, "0 n. B. Salz")],
    ["a vague line that is a heading", stored(null, null, "n. B. Soße:")],
    ['a unit with "of" and nothing', stored(1, null, "cup of")],
    ['a unit with punctuated "of," and nothing', stored(1, null, "cup of,")],
    ['a unit with punctuated "of," before food', stored(1, null, "cup of, milk")],
    ['a vague unit with "of" and nothing', stored(null, null, "handful of")],
    ['"of of"', stored(1, null, "cup of of milk")],
    ['"of" followed by punctuated "of,"', stored(1, null, "cup of of, milk")],
    ["a food that starts with a digit", stored(1, null, "EL 200g")],
    ["a food that starts with a unit word", stored(1, null, "EL TL Salz")],
    ["a food that starts with a punctuated unit word", stored(1, null, "cup EL, salt")],
    ["a food that starts with a parenthesised unit word", stored(1, null, "cup (EL) salt")],
    ["a food containing no letter at all", stored(1, null, "cup (2)")],
    ["a range, which only this release stores", { ...stored(2, null, "ml 300ml"), amountMax: 300 }],
    ["a name that opens with a multiplier sign", stored(2, null, "x eggs")],
  ])("leaves %s alone", (_case, line) => {
    expect(fromOlderRelease(line, units)).toBe(line);
  });

  it("leaves a vague unit the instance's map lacks", () => {
    const { pinch: _pinch, ...withoutPinch } = units;
    const line = stored(null, null, "Prise Salz");

    expect(fromOlderRelease(line, units)).toEqual(stored(null, "pinch", "Salz"));
    expect(fromOlderRelease(line, withoutPinch)).toBe(line);
  });

  it("leaves a unit the instance's map lacks", () => {
    const { can: _can, ...withoutCan } = units;
    const line = stored(1, null, "can of chickpeas");

    expect(fromOlderRelease(line, withoutCan)).toBe(line);
  });

  it("leaves a line behind a longer spelling of another unit than the parse's", () => {
    const withSpoons: UnitsMap = {
      ...units,
      teaspoon: { ...units.teaspoon!, alternates: [...units.teaspoon!.alternates, "c. à c."] },
      tablespoon: {
        ...units.tablespoon!,
        alternates: [...units.tablespoon!.alternates, "c. à s."],
      },
    };

    // The parse reads these as a cup: it matches a multi-word unit only as spelled, dots and all.
    for (const name of ["c à c sel", "c à s d'huile"]) {
      const line = stored(1, null, name);

      expect(fromOlderRelease(line, withSpoons)).toBe(line);
    }
  });

  it("reads a numeric string as its number, and leaves anything else", () => {
    const line = (amount: unknown, name: string) => ({ ...stored(null, null, name), amount });
    const pinch = line("1.000", "Prise Salz") as StoredLine;
    const tablespoon = line("1.000", "EL Öl") as StoredLine;

    // As the number 1 reads it, with the stored amount kept.
    expect(fromOlderRelease(pinch, units)).toEqual({ ...pinch, unit: "pinch", name: "Salz" });
    expect(fromOlderRelease(stored(1, null, "Prise Salz"), units)).toEqual(
      stored(1, "pinch", "Salz")
    );
    expect(fromOlderRelease(tablespoon, units)).toEqual({
      ...tablespoon,
      unit: "tablespoon",
      name: "Öl",
    });
    for (const amount of ["", "abc", "NaN", Number.NaN, Number.POSITIVE_INFINITY]) {
      const unitless = line(amount, "EL Öl") as StoredLine;
      const withUnit = { ...stored(null, "el", "Öl"), amount } as StoredLine;

      expect(fromOlderRelease(unitless, units)).toBe(unitless);
      expect(fromOlderRelease(withUnit, units)).toBe(withUnit);
    }
  });

  it("never reads a stored amount as thousands", () => {
    expect(fromOlderRelease(stored(1, "g", "flour"), units)).toEqual(stored(1, "gram", "flour"));
    expect(fromOlderRelease(stored(1.125, null, "g flour"), units)).toEqual(
      stored(1.125, "gram", "flour")
    );
    expect(fromOlderRelease(stored(1, null, "-1.500 g Mehl"), units)).toEqual({
      ...stored(1, "gram", "Mehl"),
      amountMax: 1.5,
    });
  });

  it("never reads a stored line with the thousands or list rules", () => {
    // Read as a list, "2 -1,500 g Mehl" would be a range of 2 to 1500 grams.
    const line = stored(2, null, "-1,500 g Mehl");

    expect(fromOlderRelease(line, units)).toBe(line);
  });

  it("never reads a comma as a thousand in a range remnant", () => {
    // Same output as release f4ea47885: the comma is a decimal, so 1500 never appears.
    expect(fromOlderRelease(stored(1, null, "-1,500 g Mehl"), units)).toEqual({
      ...stored(1, "gram", "Mehl"),
      amountMax: 1.5,
    });
  });

  it("maps an old unit id, and keeps one the map can't place", () => {
    expect(unitFromOlderRelease("el", units)).toBe("tablespoon");
    expect(unitFromOlderRelease("tl", units)).toBe("teaspoon");
    expect(unitFromOlderRelease("Packs", units)).toBe("pack");
    expect(unitFromOlderRelease("Trays", units)).toBe("Trays");
    expect(unitFromOlderRelease("tablespoon", units)).toBe("tablespoon");
    expect(unitFromOlderRelease(null, units)).toBeNull();
  });
});

describe("the parser's own sizes", () => {
  it.each([
    ["2 Large eggs", 2, null, "Large eggs"],
    ["1 LG egg", 1, null, "LG egg"],
    ["2 lg. eggs", 2, null, "lg. eggs"],
    ["1 med. onion", 1, null, "med. onion"],
    ["2 small tbsp oil", 2, null, "small tbsp oil"],
    ["1 medium-large onion", 1, null, "medium-large onion"],
    ["large eggs", null, null, "large eggs"],
    ["2large eggs", 2, null, "large eggs"],
    ["eggs 2 large", 2, null, "eggs large"],
    ["1,000 large eggs", 1, null, "large eggs"],
    ["2 Large splash milk", 2, "large_splash", "milk"],
  ])("reads %j with the size in the name", (text, amount, unit, name) => {
    expect(parseIngredientLine(text, units)).toEqual({ amount, amountMax: null, unit, name });
    expect(parseGroceryLine(text, units)).toEqual({ amount, unit, name });
  });

  it("reads a size in the name in a comma-decimal list", () => {
    expect(parseIngredientLines(["0,5 l Milch", "1,5 large eggs"], units)[1]).toEqual({
      amount: 1.5,
      amountMax: null,
      unit: null,
      name: "large eggs",
    });
  });

  it("keeps a size the units map spells as its unit", () => {
    expect(parseIngredientLine("2 large eggs", withLarge)).toMatchObject({
      unit: "big",
      name: "eggs",
    });
    expect(parseIngredientLine("2 lg. eggs", withLarge)).toMatchObject({
      unit: "big",
      name: "eggs",
    });
    expect(parseIngredientLine("2 med eggs", withLarge)).toMatchObject({
      unit: null,
      name: "med eggs",
    });
    expect(
      parseEditedGroceryLine("3 large eggs", { unit: "big", name: "eggs" }, withLarge)
    ).toEqual({
      amount: 3,
      unit: "big",
      name: "eggs",
    });
  });

  it("never keeps an edited row's size as its unit", () => {
    expect(parseEditedGroceryLine("3 large eggs", { unit: "large", name: "eggs" }, units)).toEqual({
      amount: 3,
      unit: null,
      name: "large eggs",
    });
    expect(parseEditedGroceryLine("3 Large eggs", { unit: "Large", name: "eggs" }, units)).toEqual({
      amount: 3,
      unit: null,
      name: "Large eggs",
    });
  });

  const stored = (amount: number | string | null, unit: string | null, name: string) => ({
    amount,
    amountMax: null,
    unit,
    name,
  });

  it.each([
    ["large", stored(2, "large", "eggs"), stored(2, null, "large eggs")],
    ['"Large" as stored', stored(2, "Large", "eggs"), stored(2, null, "Large eggs")],
    [
      "a numeric string amount",
      stored("2.000", "md.", "onions"),
      stored("2.000", null, "md. onions"),
    ],
    ["no amount", stored(null, "small", "onion"), stored(null, null, "small onion")],
    [
      "a range, its upper amount kept",
      { ...stored(2, "lg.", "eggs"), amountMax: 3 },
      { ...stored(2, null, "lg. eggs"), amountMax: 3 },
    ],
    [
      "a map unit it then starts, read as the parse reads it",
      stored(1, "large", "pinch salt"),
      stored(1, "generous_pinch", "salt"),
    ],
  ])("fromOlderRelease moves a stored size into the name: %s", (_case, line, expected) => {
    expect(fromOlderRelease(line, units)).toEqual(expected);
    expect(fromOlderRelease(expected, units)).toEqual(expected);
  });

  it.each([
    ["a heading", stored(2, "large", "# Sauce")],
    ["a line break", stored(2, "large", "Salz\nPfeffer")],
    ["a name that names no food", stored(2, "large", "")],
    ["an amount that is no number", stored("x", "large", "eggs")],
  ])("fromOlderRelease leaves a stored size on %s", (_case, line) => {
    expect(fromOlderRelease(line, units)).toBe(line);
  });

  it("moves a size to the name only where the map spells no unit with it and the name is a line", () => {
    const sent = (unit: string, name: string) => ({ amount: 2, amountMax: null, unit, name });

    expect(withSizeInName(sent("Large", "eggs"), units)).toEqual({
      ...sent("Large", "Large eggs"),
      unit: null,
    });
    for (const [unit, name, map] of [
      ["large", "eggs", withLarge],
      ["tablespoon", "oil", units],
      ["large", "# Sauce", units],
      ["large", "Salz\nPfeffer", units],
    ] as const) {
      const line = sent(unit, name);

      expect(withSizeInName(line, map)).toBe(line);
    }
  });

  it("fromOlderRelease reads a size the units map spells as its unit", () => {
    expect(fromOlderRelease(stored(2, "large", "eggs"), withLarge)).toEqual(
      stored(2, "big", "eggs")
    );
  });
});

describe("a number glued to a word", () => {
  it.each([
    ["2-pound chicken", 2],
    ["400-g can tomatoes", 400],
    ["1-inch piece ginger", 1],
  ])("still scales the recipe line %s", (text, amount) => {
    expect(parseIngredientLine(text, units)?.amount).toBe(amount);
  });

  it.each([
    "7up",
    "7-up",
    "7-Up cola",
    "6eggs",
    "100% juice",
    "50% vet kaas",
    "2-persoons lasagne",
    "4-kaas pizza",
    "5-spice",
    "7-up 2",
  ])("is the typed name %s", (text) => {
    expect(parseGroceryLine(text, units)).toEqual({ amount: null, unit: null, name: text });
  });

  it.each([
    ["2kg rice", 2, "kilogram", "rice"],
    ["500g bloem", 500, "gram", "bloem"],
    ["1,5l melk", 1.5, "liter", "melk"],
    ["2dl room", 2, "deciliter", "room"],
    ["2x eggs", 2, null, "eggs"],
    ["2X eggs", 2, null, "eggs"],
    ["2× eggs", 2, null, "eggs"],
    ["2 x eggs", 2, null, "eggs"],
    ["2-3 apples", 3, null, "apples"],
    ["1-2 el olie", 2, "tablespoon", "olie"],
    ["1/2 lemon", 0.5, null, "lemon"],
    ["1½ lemon", 1.5, null, "lemon"],
    ["2 loaves bread", 2, null, "loaves bread"],
    ["5 spice powder", 5, null, "spice powder"],
    ["7 up", 7, null, "up"],
    ["2 7-up", 2, null, "7-up"],
    ["6eggs, beaten", 6, null, "eggs, beaten"],
    ["3cdas azúcar", 3, null, "cdas azúcar"],
    ["2bananas rijp", 2, null, "bananas rijp"],
    ["3in1 coffee", 3, null, "in1 coffee"],
    ["2large eggs", 2, null, "large eggs"],
    ["2large, brown eggs", 2, null, "large, brown eggs"],
    ["2-large eggs", 2, null, "-large eggs"],
    ["1.5-liter soda", 1.5, null, "-liter soda"],
    ["2-pound chicken", 2, null, "-pound chicken"],
    ["8-fluid ounce cream", 8, null, "-fluid ounce cream"],
  ])("leaves the typed line %s as it was", (text, amount, unit, name) => {
    expect(parseGroceryLine(text, units)).toEqual({ amount, unit, name });
  });

  it("is the amount of an edited line's own unit, one the map does not know too", () => {
    const line = { unit: "zak", name: "rijst" };
    const { bag: _bag, ...withoutBag } = units;

    expect(parseEditedGroceryLine("2zak rijst", line, withoutBag)).toEqual({ ...line, amount: 2 });
    expect(parseEditedGroceryLine("7up", line, withoutBag)).toEqual({
      amount: null,
      unit: null,
      name: "7up",
    });
  });
});
