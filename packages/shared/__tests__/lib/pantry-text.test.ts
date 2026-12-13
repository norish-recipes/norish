import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseGroceryLine } from "@norish/shared/lib/ingredient-line";
import { readPantryText } from "@norish/shared/lib/pantry-text";

const units = defaultUnits as UnitsMap;
const read = (text: string, locale = "nl") => readPantryText(text, locale, units);
const plain = (name: string) => ({ name, amount: null, unit: null, expiryDate: null });

// The app's locales, by the order each writes a date in.
const DAY_FIRST = [
  ...["nl", "de-formal", "de-informal", "fr", "es", "ru", "no", "pl", "da", "it"],
  ...["pt-BR", "bg", "fi", "uk", "ar", "cs"],
];
const ORDERS = [
  ["18-12-2026", DAY_FIRST],
  ["12-18-2026", ["en"]],
  ["2026-12-18", ["ko", "sv"]],
] as const;

describe("readPantryText", () => {
  it.each(ORDERS)("reads %s in the locales that write it so", (written, locales) => {
    for (const locale of locales) {
      for (const date of [written, written.replaceAll("-", "/"), written.replaceAll("-", ".")]) {
        expect(read(`bread ${date}`, locale), locale).toEqual({
          ...plain("bread"),
          expiryDate: "2026-12-18",
        });
      }
    }
    for (const [other] of ORDERS.filter(([other]) => other !== written)) {
      for (const locale of locales) {
        expect(read(`bread ${other}`, locale), locale).toEqual(plain(`bread ${other}`));
      }
    }
  });

  it("reads amount, unit, name and date, one-digit day and month too", () => {
    expect(read("2 cans tomatoes 8-1-2027")).toEqual({
      name: "tomatoes",
      amount: 2,
      unit: "can",
      expiryDate: "2027-01-08",
    });
    expect(read("  bread 18-12-2026  ").expiryDate).toBe("2026-12-18");
    expect(read("bread 29-02-2028").expiryDate).toBe("2028-02-29");
    // A day gone by is still a date.
    expect(read("bread 1-1-2001").expiryDate).toBe("2001-01-01");
    expect(read("18-12-2026")).toEqual({ ...plain(""), expiryDate: "2026-12-18" });
  });

  it.each([
    "bread 31-02-2026",
    "bread 29-02-2026",
    "bread 18-13-2026",
    "bread 18-12-0000",
    "bread 18-12-26",
    "bread 8/1.2027",
    "bread 18-12-2026.",
    "bread 18-12",
    "bread 18/12",
    "bread friday",
    "18-12",
    "7-up",
  ])("keeps %s in the name", (text) => {
    expect(read(text)).toEqual(plain(text));
  });

  it("reads the rest of a line as ever beside what stays in the name", () => {
    expect(read("2 cans tomatoes 31-02-2026")).toMatchObject({
      name: "tomatoes 31-02-2026",
      amount: 2,
      unit: "can",
    });
    expect(read("2 7-up 18-12-2026")).toMatchObject({ name: "7-up", amount: 2 });
    expect(read("1/2 lemon")).toMatchObject({ name: "lemon", amount: 0.5 });
    expect(read("2-3 apples")).toMatchObject({ name: "apples", amount: 3 });
    expect(read("2x eggs")).toMatchObject({ name: "eggs", amount: 2 });
    expect(read("1-1/2 lemons")).toMatchObject({ name: "lemons" });
    expect(read("500g flour")).toMatchObject({ name: "flour", amount: 500, unit: "gram" });
    // As the column holds it.
    expect(read("1/3 lemon").amount).toBe(0.333);
  });

  // Each text with the word that is taken out of it: the rest reads as the grocery field reads it.
  it.each([
    ["31-02-2026 1,000 g rice", "31-02-2026", "nl"],
    ["31-02-2026 2-3 apples", "31-02-2026", "nl"],
    ["2 31-02-2026 kg rice", "31-02-2026", "nl"],
    ["18-12-2026 bread", "18-12-2026", "en"],
    ["bread 18-12-2026 sliced", "18-12-2026", "nl"],
    ["2 cans 18-12-26 tomatoes", "18-12-26", "nl"],
    ["2 l milk 12/18", "12/18", "en"],
    ["milk 3/2", "3/2", "nl"],
    ["milk 18-12", "18-12", "nl"],
    ["milk 12.18", "12.18", "ko"],
    ["500 g flour 29-02", "29-02", "nl"],
  ])("takes %s apart around %s", (text, word, locale) => {
    const rest = parseGroceryLine(
      text
        .split(" ")
        .filter((part) => part !== word)
        .join(" "),
      units
    )!;
    const expected = { name: `${rest.name} ${word}`, amount: rest.amount, unit: rest.unit };

    expect(read(text, locale)).toEqual({ ...expected, expiryDate: null });
    expect(
      read(
        `${text} ${locale === "en" ? "12-18-2026" : locale === "ko" ? "2026-12-18" : "18-12-2026"}`,
        locale
      )
    ).toEqual({ ...expected, expiryDate: "2026-12-18" });
  });

  it("reads 1000 g beside a date that does not exist", () => {
    expect(read("31-02-2026 1,000 g rice")).toMatchObject({ amount: 1000, unit: "gram" });
    expect(read("2 31-02-2026 kg rice")).toMatchObject({
      name: "rice 31-02-2026",
      amount: 2,
      unit: "kilogram",
    });
  });

  // Nothing is taken out of these: the parser reads them whole.
  it.each([
    ["milk 18-12/26", "nl"],
    ["milk 2026-12/18", "nl"],
    ["1-2.25 kg rice", "nl"],
    ["10-1/2 kg rice", "nl"],
    ["2  kg   brown   rice", "nl"],
    ["7-up  cola", "nl"],
    ["coke 0.5", "nl"],
    ["coke 0.5", "en"],
    ["milk 18-12", "en"],
    ["milk 12/18", "nl"],
    ["1/2 lemon", "nl"],
    ["2-3 apples", "nl"],
    ["1-1/2 lemons", "nl"],
    ["1.5-2 kg potatoes", "nl"],
    ["2kg rice 2kg", "nl"],
    ["2x eggs 2x", "nl"],
    ["norishheldword", "nl"],
    ["7up", "nl"],
    ["1,5 kg rijst", "nl"],
    ["2kg(26-1-2) rice", "nl"],
    ["(18-12-2026)", "nl"],
    ["1-2-3-4", "nl"],
    ["1.2.3.4", "nl"],
  ])("reads %s (%s) as the grocery field does", (text, locale) => {
    const line = parseGroceryLine(text, units)!;
    const expected = { name: line.name, amount: line.amount, unit: line.unit };

    expect(read(text, locale)).toEqual({ ...expected, expiryDate: null });
    expect(read(`${text} ${locale === "en" ? "12-18-2026" : "18-12-2026"}`, locale)).toEqual({
      ...expected,
      expiryDate: "2026-12-18",
    });
  });

  it("keeps a word ending in three numbers in the name, a date or not", () => {
    expect(read("bread18-12-2026")).toEqual(plain("bread18-12-2026"));
    expect(read("abc18-12-2026")).toEqual(plain("abc18-12-2026"));
    // The rest is "2 kg", which the parser reads as 2 of "kg".
    expect(read("2 kg bread18-12-2026")).toEqual({
      ...plain("kg bread18-12-2026"),
      amount: 2,
    });
  });

  it.each(["sv", "ko"])("takes a two-digit year-first date out of the line in %s", (locale) => {
    expect(read("26-1-2 milk", locale)).toEqual(plain("milk 26-1-2"));
  });

  it.each(["31-02-2026", "18-12-26", "26-1-2", "1.2.3", "1/22/333"])(
    "takes %s for a date written wrong",
    (word) => {
      expect(read(`${word} 2 kg rice`)).toMatchObject({
        name: `rice ${word}`,
        amount: 2,
        unit: "kilogram",
      });
    }
  );

  it("is the text where nothing is left to read beside the date-like words", () => {
    expect(read("31-02-2026")).toEqual(plain("31-02-2026"));
    expect(read("31-02-2026 18-12-26")).toEqual(plain("31-02-2026 18-12-26"));
    expect(read("31-02-2026 18-12-2026")).toEqual({
      ...plain("31-02-2026"),
      expiryDate: "2026-12-18",
    });
    expect(read("norishheldword 18-12-2026").name).toBe("norishheldword");
  });

  it("asks Intl for a locale's date order once", () => {
    const format = vi.spyOn(Intl, "DateTimeFormat");

    for (const text of ["bread 18-12-2026", "bread 18-12", "bread 1-1-2027"]) read(text, "de-AT");

    expect(format).toHaveBeenCalledTimes(1);
    format.mockRestore();
  });
});
