import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

const units = defaultUnits as UnitsMap;
const read = (phrase: string, locale: string) => readSpokenPhrase(phrase, locale, units);
const food = (name: string, amount: number | null = null, unit: string | null = null) => ({
  name,
  amount,
  unit,
  expiryDate: null,
});

describe("readSpokenPhrase", () => {
  it("splits at commas and at and, and reads spoken numbers as amounts, the rest as the field would", () => {
    expect(read("Two litres of milk, a loaf of bread and six eggs.", "en")).toEqual([
      food("milk", 2, "liter"),
      food("loaf of bread", 1),
      food("eggs", 6),
    ]);
  });

  it("reads Dutch, German and French with their own and and numbers", () => {
    expect(read("twee liter melk en zes eieren", "nl")).toEqual([
      food("melk", 2, "liter"),
      food("eieren", 6),
    ]);
    expect(read("Zwei Liter Milch und 500 Gramm Mehl", "de-informal")).toEqual([
      food("Milch", 2, "liter"),
      food("Mehl", 500, "gram"),
    ]);
    expect(read("deux litres de lait et une baguette", "fr")).toEqual([
      food("de lait", 2, "liter"),
      food("baguette", 1),
    ]);
  });

  it("knows each language's other and, and a language without number words", () => {
    expect(read("leche y pan e higos", "es")).toEqual([food("leche"), food("pan"), food("higos")]);
    expect(read("우유 및 빵", "ko")).toEqual([food("우유"), food("빵")]);
    expect(read("우유 그리고 빵", "ko")).toEqual([food("우유"), food("빵")]);
    expect(read("mléko a chléb", "cs")).toEqual([food("mléko"), food("chléb")]);
  });

  it("makes no part of a trailing and while the words still come", () => {
    expect(read("milk and", "en")).toEqual([food("milk")]);
    expect(read("and", "en")).toEqual([]);
  });

  it("keeps a decimal comma and the date the field reads", () => {
    expect(read("1,5 liter melk 18-12-2026", "nl")).toEqual([
      { ...food("melk", 1.5, "liter"), expiryDate: "2026-12-18" },
    ]);
  });

  it("leaves a spoken date as words, and a number word inside a name alone", () => {
    expect(read("milk best before Friday", "en")).toEqual([food("milk best before Friday")]);
    expect(read("one", "en")).toEqual([food("one")]);
  });

  it("splits at a comma between words, not in a decimal", () => {
    expect(read("milk,bread", "en")).toEqual([food("milk"), food("bread")]);
    expect(read("1,5 liter melk", "nl")).toEqual([food("melk", 1.5, "liter")]);
  });

  it("reads a spoken half, and splits at no and after a bare number", () => {
    expect(read("one and a half litres of milk", "en")).toEqual([food("milk", 1.5, "liter")]);
    expect(read("2 and a half kilos of flour", "en")).toEqual([food("flour", 2.5, "kilogram")]);
    expect(read("anderhalve liter melk en twee en een halve kilo bloem", "nl")).toEqual([
      food("melk", 1.5, "liter"),
      food("bloem", 2.5, "kilogram"),
    ]);
    expect(read("anderthalb Liter Milch und eineinhalb Kilo Mehl", "de-formal")).toEqual([
      food("Milch", 1.5, "liter"),
      food("Mehl", 1.5, "kilogram"),
    ]);
    expect(read("un kilo et demi de farine", "fr")).toEqual([food("de farine", 1.5, "kilogram")]);
    expect(read("2 and 3 apples", "en")).toHaveLength(1);
    expect(read("milk,one and a half litres of water", "en")).toEqual([
      food("milk"),
      food("water", 1.5, "liter"),
    ]);
  });
});
