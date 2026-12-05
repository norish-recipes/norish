import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import {
  fromOlderRelease,
  LANGUAGE_LEAD,
  parseGroceryLine,
  parseIngredientLine,
  parseIngredientLines,
  unitFromOlderRelease,
  voteLanguage,
} from "@norish/shared/lib/ingredient-line";
import { GROUP_MARKS, lineLanguageOf } from "@norish/shared/lib/line-languages";

const units = defaultUnits as UnitsMap;
const read = (text: string, language?: string) => {
  const line = parseIngredientLine(text, units, language);

  return line && [line.amount, line.amountMax, line.unit, line.name];
};

describe("line languages", () => {
  it("ships each language's thousands mark as Intl writes it", () => {
    for (const [language, group] of Object.entries(GROUP_MARKS)) {
      const parts = new Intl.NumberFormat(`${language}-u-nu-latn`).formatToParts(1234567.5);
      const written = parts.find((part) => part.type === "group")?.value ?? "";

      expect([language, /\s/.test(written) ? " " : written]).toEqual([language, group]);
    }
  });

  it.each([
    ["de-DE", "de"],
    ["pt-BR", "pt"],
    ["de-formal", "de"],
    ["NL", "nl"],
    ["zh-CN", null],
    ["", null],
    [null, null],
  ])("reads %s as %s", (locale, language) => {
    expect(lineLanguageOf(locale)).toBe(language);
  });
});

describe("the vote", () => {
  const german = ["1.000 g Mehl", "2 EL Öl", "1 TL Salz", "1 Prise Zucker"];

  it("goes to the language that leads every other by two lines", () => {
    expect(LANGUAGE_LEAD).toBe(2);
    expect(voteLanguage(german, units).language).toBe("de");
    // "EL" is Dutch too, so German leads by one line.
    expect(voteLanguage(["2 EL Öl", "1 Prise Zucker"], units).language).toBeNull();
    expect(voteLanguage(["2 EL Öl", "1 Prise Zucker", "1 Bund Petersilie"], units).language).toBe(
      "de"
    );
  });

  it("counts a line once for each language its words belong to", () => {
    // "EL" and "etwa" make one German line; "EL" is Dutch too, "g" many languages'.
    expect(voteLanguage(["2 EL Öl etwa"], units).counts).toEqual({ de: 1, nl: 1 });
    expect(voteLanguage(["100 g Mehl"], units).counts).toMatchObject({ de: 1, en: 1, fr: 1 });
  });

  it("finds no winner where two languages share the words", () => {
    // "a" is a range word in Spanish, Italian and Portuguese.
    expect(voteLanguage(["2 a 3 tomates", "1 a 2 cebollas"], units).language).toBeNull();
  });

  it("is beaten by nothing but read before the hint", () => {
    const lines = parseIngredientLines(german, units, "en");

    expect(lines[0]).toMatchObject({ amount: 1000, unit: "gram" });
    expect(parseIngredientLines(["1.000 g Mehl"], units, "de-DE")[0]?.amount).toBe(1000);
    expect(parseIngredientLines(["1.000 g Mehl"], units, "zh")[0]?.amount).toBe(1);
  });

  it("reads one line with no vote, in the language given", () => {
    expect(read("1.000 g Mehl")).toEqual([1, null, "gram", "Mehl"]);
    expect(read("1.000 g Mehl", "de")).toEqual([1000, null, "gram", "Mehl"]);
    expect(parseGroceryLine("1,5 kg aardappelen", units, "nl")).toMatchObject({ amount: 1.5 });
    expect(parseGroceryLine("1,500 g potatoes", units, "en")).toMatchObject({ amount: 1500 });
  });
});

describe("golden lines", () => {
  it.each([
    // Separators: the language's marks, for every unit.
    ["de", "1.000 g Mehl", [1000, null, "gram", "Mehl"]],
    ["de", "1,125 g Mehl", [1.125, null, "gram", "Mehl"]],
    ["de", "1.500 ml Milch", [1500, null, "milliliter", "Milch"]],
    ["de", "1.000-1.500 g Mehl", [1000, 1500, "gram", "Mehl"]],
    ["nl", "1,5 kg aardappelen", [1.5, null, "kilogram", "aardappelen"]],
    ["en", "1,125 g flour", [1125, null, "gram", "flour"]],
    ["en", "1,250 kg flour", [1250, null, "kilogram", "flour"]],
    ["en", "1,500 eggs", [1500, null, null, "eggs"]],
    ["fr", "1,000 g farine", [1, null, "gram", "farine"]],
    ["ko", "1,000g 밀가루", [1000, null, "gram", "밀가루"]],
    // The editors write a dot decimal, never one ending in 0: it stays a decimal.
    ["de", "1.125 kg Mehl", [1.125, null, "kilogram", "Mehl"]],
    ["de", "236.588 ml Milch", [236.588, null, "milliliter", "Milch"]],
    // Where the dot is no thousands mark, as today.
    ["fr", "1.000 g farine", [1, null, "gram", "farine"]],
    ["sv", "1.000 g mjöl", [1, null, "gram", "mjöl"]],
    // One-language spellings.
    ["it", "2 lt latte", [2, null, "liter", "latte"]],
    ["it", "1 lt. acqua", [1, null, "liter", "acqua"]],
    ["fr", "1 c. de farine", [1, null, null, "c. de farine"]],
    ["pt", "1 c. de açúcar", [1, null, null, "c. de açúcar"]],
    ["es", "1 c. de azúcar", [1, null, null, "c. de azúcar"]],
    ["en", "1 c. flour", [1, null, "cup", "flour"]],
    ["pt", "1 c. de chá de sal", [1, null, "teaspoon", "de sal"]],
    // Range words: only the language's own.
    ["es", "2 a 3 tomates", [2, 3, null, "tomates"]],
    ["de", "1 bis 2 EL Öl", [1, 2, "tablespoon", "Öl"]],
    ["en", "1 to 2 cups flour", [1, 2, "cup", "flour"]],
    ["en", "1 bis 2 EL Öl", [1, null, null, "bis 2 EL Öl"]],
    ["de", "1 to 2 cups flour", [1, null, null, "to 2 cups flour"]],
    ["fr", "2 a 3 tomates", [2, null, null, "a 3 tomates"]],
  ] as const)("in %s reads %j", (language, text, line) => {
    expect(read(text, language)).toEqual(line);
  });

  it.each([
    ["1.000 g Mehl", [1, null, "gram", "Mehl"]],
    ["1,125 g flour", [1125, null, "gram", "flour"]],
    ["1,250 kg flour", [1.25, null, "kilogram", "flour"]],
    ["2 lt latte", [2, null, null, "lt latte"]],
    ["1 c. de café", [1, null, "cup", "de café"]],
    ["2 a 3 tomates", [2, 3, null, "tomates"]],
    ["1 bis 2 EL Öl", [1, 2, "tablespoon", "Öl"]],
  ] as const)("with no language reads %j as before", (text, line) => {
    expect(read(text)).toEqual(line);
  });
});

describe("the older-release reading", () => {
  it("takes no language", () => {
    // The 0.28 upgrade and the Norish archive import read stored lines through these two only.
    expect(fromOlderRelease.length).toBe(2);
    expect(unitFromOlderRelease.length).toBe(2);
  });
});
