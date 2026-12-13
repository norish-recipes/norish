import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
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
    "bread 18-12/2026",
    "bread 8/1.2027",
    "bread 18-12-2026.",
    "bread 18-12",
    "bread 18/12",
    "bread friday",
    "18-12-2026 bread",
    "bread 18-12-2026 sliced",
    "bread18-12-2026",
    "18-12",
    "7-up",
    "7up",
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
});
