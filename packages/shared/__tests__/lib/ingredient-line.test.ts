import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import {
  libraryUnitWords,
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
