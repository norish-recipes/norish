import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import {
  libraryUnitWords,
  parseEditedGroceryLine,
  parseGroceryLine,
  parseIngredientLine,
  parseIngredientLines,
  storedUnit,
} from "@norish/shared/lib/ingredient-line";

import { GOLDEN_LINES } from "./golden-lines";

const units = defaultUnits as UnitsMap;

describe("parseIngredientLine, golden lines", () => {
  it.each(GOLDEN_LINES)("$lang: $text", ({ text, line }) => {
    expect(parseIngredientLine(text, units)).toEqual(line);
  });
});

describe("parseGroceryLine, golden lines", () => {
  it.each(GOLDEN_LINES)("$lang: $text", ({ text, line, grocery }) => {
    expect(parseGroceryLine(text, units)).toEqual(grocery ?? line);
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
    ["EL Öl", { unit: "EL", name: "Öl" }, { amount: null, unit: null, name: "EL Öl" }],
    [
      "lbs potatoes",
      { unit: "lbs", name: "potatoes" },
      { amount: null, unit: null, name: "lbs potatoes" },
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
    expect(parseEditedGroceryLine(text, line, units)).toEqual({ ...expected, amountMax: null });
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

  it("gives a bare word the unit a parsed line with that word gets", () => {
    const parsed = parseIngredientLines(
      words.map((word) => `1 ${word} x`),
      units
    );
    const differing = words.filter(
      (word, index) => storedUnit(word, units) !== parsed[index]?.unit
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
});
