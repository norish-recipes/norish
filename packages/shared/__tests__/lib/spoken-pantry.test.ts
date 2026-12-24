import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { RecurrenceConfig } from "@norish/shared/contracts/recurrence";
import recurrence from "@norish/config/recurrence-config.default.json";
import defaultUnits from "@norish/config/units.default.json";
import { addDays, dateKey } from "@norish/shared/lib/helpers";
import { parseRecurrence } from "@norish/shared/lib/recurrence/parser";
import {
  calendarOf,
  readSpokenGroceries,
  readSpokenPhrase,
  withoutHesitations,
} from "@norish/shared/lib/spoken-pantry";

import { rowsOf } from "../helpers/spoken-rows";

const units = defaultUnits as UnitsMap;
// Wednesday 16 December 2026.
const now = new Date(2026, 11, 16, 12);

/** The rows of a phrase read as it is heard: without its hesitations. */
const read = (said: string, locale: string) =>
  rowsOf(readSpokenPhrase(withoutHesitations(said, locale), locale, units, { now }).rows);

describe("readSpokenPhrase", () => {
  it.each<[string, string, string[]]>([
    // Parts at commas and "and", spoken numbers as amounts, the rest as the field reads it.
    [
      "en",
      "Two litres of milk, a loaf of bread and six eggs.",
      ["milk | 2 | liter | -", "loaf of bread | 1 | - | -", "eggs | 6 | - | -"],
    ],
    ["nl", "twee liter melk en zes eieren", ["melk | 2 | liter | -", "eieren | 6 | - | -"]],
    [
      "de-informal",
      "Zwei Liter Milch und 500 Gramm Mehl",
      ["Milch | 2 | liter | -", "Mehl | 500 | gram | -"],
    ],
    [
      "fr",
      "deux litres de lait et une baguette",
      ["de lait | 2 | liter | -", "baguette | 1 | - | -"],
    ],
    ["es", "leche y pan e higos", ["leche | - | - | -", "pan | - | - | -", "higos | - | - | -"]],
    ["ko", "우유 및 빵", ["우유 | - | - | -", "빵 | - | - | -"]],
    ["ko", "우유 그리고 빵", ["우유 | - | - | -", "빵 | - | - | -"]],
    ["cs", "mléko a chléb", ["mléko | - | - | -", "chléb | - | - | -"]],
    ["hu", "tej és kenyér", ["tej | - | - | -", "kenyér | - | - | -"]],
    ["en", "milk and", ["milk | - | - | -"]],
    ["en", "and", []],
    ["en", "one", ["one | - | - | -"]],
    ["en", "milk,bread", ["milk | - | - | -", "bread | - | - | -"]],
    ["nl", "1,5 liter melk", ["melk | 1.5 | liter | -"]],
    ["en", "2% milk and six eggs", ["2% milk | - | - | -", "eggs | 6 | - | -"]],
    ["en", "2 % milk", ["2% milk | - | - | -"]],
    ["en", "chicken breast", ["chicken breast | - | - | -"]],
    ["en", "two litres of semi skimmed milk", ["semi skimmed milk | 2 | liter | -"]],
    ["en", "milk two litres", ["milk two litres | - | - | -"]],
    ["nl", "melk brood eieren", ["melk brood eieren | - | - | -"]],
    // Halves, and no split at an "and" after a bare number.
    ["en", "one and a half litres of milk", ["milk | 1.5 | liter | -"]],
    ["en", "2 and a half kilos of flour", ["flour | 2.5 | kilogram | -"]],
    [
      "nl",
      "anderhalve liter melk en twee en een halve kilo bloem",
      ["melk | 1.5 | liter | -", "bloem | 2.5 | kilogram | -"],
    ],
    [
      "de-formal",
      "anderthalb Liter Milch und eineinhalb Kilo Mehl",
      ["Milch | 1.5 | liter | -", "Mehl | 1.5 | kilogram | -"],
    ],
    ["fr", "un kilo et demi de farine", ["de farine | 1.5 | kilogram | -"]],
    ["en", "2 and 3 apples", ["and 3 apples | 2 | - | -"]],
    ["en", "milk,one and a half litres of water", ["milk | - | - | -", "water | 1.5 | liter | -"]],
    // Dates in digits: the field's own, the others kept in the name, never an amount.
    ["nl", "1,5 liter melk 18-12-2026", ["melk | 1.5 | liter | 2026-12-18"]],
    ["nl", "melk tot 18-12-2026", ["melk | - | - | 2026-12-18"]],
    ["en", "milk 18.12.", ["milk 18.12. | - | - | -"]],
    ["en", "milk 18.12.2026", ["milk 18.12.2026 | - | - | -"]],
    ["en", "milk 2026-12-18", ["milk 2026-12-18 | - | - | -"]],
    ["en", "2 litres of milk until 18/12", ["milk until 18/12 | 2 | liter | -"]],
    ["de-formal", "Milch bis 18.12.", ["Milch bis 18.12. | - | - | -"]],
    ["en", "1/2 cup flour", ["flour | 0.5 | cup | -"]],
    ["de-formal", "Eier 6. Milch", ["Eier | 6 | - | -", "Milch | - | - | -"]],
    // A lead-in and a day, or a weekday or relative day alone after the name, date the row.
    [
      "en",
      "two litres of milk best before Friday, a loaf of bread and six eggs",
      ["milk | 2 | liter | 2026-12-18", "loaf of bread | 1 | - | -", "eggs | 6 | - | -"],
    ],
    [
      "nl",
      "twee liter melk tot vrijdag, een brood en zes eieren",
      ["melk | 2 | liter | 2026-12-18", "brood | 1 | - | -", "eieren | 6 | - | -"],
    ],
    ["en", "butter best before tomorrow", ["butter | - | - | 2026-12-17"]],
    ["en", "yoghurt use by today", ["yoghurt | - | - | 2026-12-16"]],
    ["en", "yoghurt until the day after tomorrow", ["yoghurt | - | - | 2026-12-18"]],
    ["en", "milk the day after tomorrow", ["milk | - | - | 2026-12-18"]],
    ["en", "milk tomorrow", ["milk | - | - | 2026-12-17"]],
    ["en", "pizza Friday", ["pizza | - | - | 2026-12-18"]],
    ["en", "milk on Friday", ["milk | - | - | 2026-12-18"]],
    ["en", "milk Wednesday", ["milk | - | - | 2026-12-16"]],
    ["en", "milk expires on Monday", ["milk | - | - | 2026-12-21"]],
    ["en", "milk good until Sunday", ["milk | - | - | 2026-12-20"]],
    ["en", "milk till Saturday", ["milk | - | - | 2026-12-19"]],
    ["en", "milk by Thursday", ["milk | - | - | 2026-12-17"]],
    ["en", "milk 2 litres until Friday", ["milk | 2 | liter | 2026-12-18"]],
    ["nl", "anderhalve liter melk tot morgen", ["melk | 1.5 | liter | 2026-12-17"]],
    ["nl", "melk tot en met vrijdag", ["melk | - | - | 2026-12-18"]],
    ["nl", "melk ten minste houdbaar tot overmorgen", ["melk | - | - | 2026-12-18"]],
    ["nl", "kaas te gebruiken tot zaterdag", ["kaas | - | - | 2026-12-19"]],
    ["de-formal", "Milch mindestens haltbar bis Freitag", ["Milch | - | - | 2026-12-18"]],
    ["de-formal", "Milch bis übermorgen", ["Milch | - | - | 2026-12-18"]],
    ["fr", "deux litres de lait jusqu'à vendredi", ["de lait | 2 | liter | 2026-12-18"]],
    ["fr", "du lait à consommer avant demain", ["du lait | - | - | 2026-12-17"]],
    ["es", "leche hasta el viernes", ["leche | - | - | 2026-12-18"]],
    ["es", "leche consumir antes del sábado", ["leche | - | - | 2026-12-19"]],
    ["it", "latte fino a venerdì", ["latte | - | - | 2026-12-18"]],
    ["it", "latte entro domani", ["latte | - | - | 2026-12-17"]],
    ["pt-BR", "leite até sexta-feira", ["leite | - | - | 2026-12-18"]],
    ["pt-BR", "leite até sexta", ["leite | - | - | 2026-12-18"]],
    ["pt-BR", "leite até segunda feira", ["leite | - | - | 2026-12-21"]],
    ["da", "mælk bedst før fredag", ["mælk | - | - | 2026-12-18"]],
    ["no", "melk best før fredag", ["melk | - | - | 2026-12-18"]],
    ["sv", "mjölk bäst före fredag", ["mjölk | - | - | 2026-12-18"]],
    ["bg", "мляко до петък", ["мляко | - | - | 2026-12-18"]],
    ["ru", "молоко до завтра", ["молоко | - | - | 2026-12-17"]],
    ["ar", "حليب حتى الجمعة", ["حليب | - | - | 2026-12-18"]],
    // A day number after a lead-in, with a month, a year or a weekday: the first day that fits.
    ["en", "milk use by the 20th", ["milk | - | - | 2026-12-20"]],
    ["en", "milk until the 15th", ["milk | - | - | 2027-01-15"]],
    ["en", "yoghurt until the 24th of December", ["yoghurt | - | - | 2026-12-24"]],
    ["en", "milk until Friday the 25th", ["milk | - | - | 2026-12-25"]],
    // A weekday and a day number without a month: only within the coming 31 days.
    ["en", "milk until Monday the 11th", ["milk | - | - | 2027-01-11"]],
    ["en", "milk until Friday the 24th", ["milk until Friday the 24th | - | - | -"]],
    [
      "en",
      "milk until Friday the 31st of February",
      ["milk until Friday the 31st of February | - | - | -"],
    ],
    ["en", "milk best before Friday 25 December", ["milk | - | - | 2026-12-25"]],
    ["en", "milk until December 24 2027", ["milk | - | - | 2027-12-24"]],
    ["nl", "kaas tot 23 december", ["kaas | - | - | 2026-12-23"]],
    ["nl", "melk tot de 20e", ["melk | - | - | 2026-12-20"]],
    ["nl", "melk tot 24 december 2027", ["melk | - | - | 2027-12-24"]],
    ["de-formal", "Milch bis 18. Dezember", ["Milch | - | - | 2026-12-18"]],
    ["de-formal", "Milch bis zum 20.", ["Milch | - | - | 2026-12-20"]],
    ["de-formal", "Milch bis Freitag den 25", ["Milch | - | - | 2026-12-25"]],
    ["fr", "du lait jusqu’au vendredi 25 décembre", ["du lait | - | - | 2026-12-25"]],
    ["es", "leche hasta el 24 de diciembre", ["leche | - | - | 2026-12-24"]],
    ["it", "latte entro il 20 gennaio", ["latte | - | - | 2027-01-20"]],
    ["pt-BR", "leite até o dia 20 de dezembro", ["leite | - | - | 2026-12-20"]],
    ["da", "mælk til den 20. december", ["mælk | - | - | 2026-12-20"]],
    ["no", "melk til 2. januar", ["melk | - | - | 2027-01-02"]],
    ["sv", "mjölk till den 20 december", ["mjölk | - | - | 2026-12-20"]],
    ["pl", "mleko do 20 grudnia", ["mleko | - | - | 2026-12-20"]],
    ["cs", "mléko do 18. prosince", ["mléko | - | - | 2026-12-18"]],
    ["uk", "молоко до 20 грудня", ["молоко | - | - | 2026-12-20"]],
    // A part that is only a lead-in and a day dates the part right before it, if that has none.
    ["en", "Milk, best before Friday", ["Milk | - | - | 2026-12-18"]],
    ["nl", "melk, houdbaar tot vrijdag", ["melk | - | - | 2026-12-18"]],
    ["en", "milk and eggs, best before Friday", ["milk | - | - | -", "eggs | - | - | 2026-12-18"]],
    ["en", "milk 2 litres, until Friday", ["milk | 2 | liter | 2026-12-18"]],
    [
      "en",
      "milk until Friday, best before Saturday",
      ["milk | - | - | 2026-12-18", "best before Saturday | - | - | -"],
    ],
    ["en", "best before Friday, milk", ["best before Friday | - | - | -", "milk | - | - | -"]],
    ["en", "milk, Friday", ["milk | - | - | -", "Friday | - | - | -"]],
    ["en", "milk and bread until Friday", ["milk | - | - | -", "bread | - | - | 2026-12-18"]],
    // Days it can't read for sure stay in the name, as do ordinary words that look like days.
    ["en", "milk until next Friday", ["milk until next Friday | - | - | -"]],
    [
      "nl",
      "drie peren en een zak aardappelen tot volgende week maandag",
      ["peren | 3 | - | -", "aardappelen tot volgende week maandag | 1 | bag | -"],
    ],
    [
      "en",
      "milk until the twenty fifth of December",
      ["milk until the twenty fifth of December | - | - | -"],
    ],
    ["en", "milk until the second", ["milk until the second | - | - | -"]],
    [
      "nl",
      "melk tot vijfentwintigste december",
      ["melk tot vijfentwintigste december | - | - | -"],
    ],
    ["en", "milk until December", ["milk until December | - | - | -"]],
    ["en", "milk until may", ["milk until may | - | - | -"]],
    ["nl", "melk tot 15 december 2026", ["melk tot 15 december 2026 | - | - | -"]],
    ["en", "milk tomorrow or Friday", ["milk tomorrow or Friday | - | - | -"]],
    ["en", "milk two weeks", ["milk two weeks | - | - | -"]],
    ["en", "Friday pizza", ["Friday pizza | - | - | -"]],
    ["en", "sun-dried tomatoes", ["sun-dried tomatoes | - | - | -"]],
    ["en", "milk until Friday then two eggs", ["milk until Friday then two eggs | - | - | -"]],
    ["en", "milk December 24", ["milk December | 24 | - | -"]],
    ["en", "Friday", ["Friday | - | - | -"]],
    // An "and" after a number that ends a day splits, a comma inside a day is no pause.
    ["en", "milk until January 2 and bread", ["milk | - | - | 2027-01-02", "bread | - | - | -"]],
    ["nl", "melk tot 2 januari en brood", ["melk | - | - | 2027-01-02", "brood | - | - | -"]],
    [
      "de-formal",
      "Milch bis 2. Januar und Brot",
      ["Milch | - | - | 2027-01-02", "Brot | - | - | -"],
    ],
    ["en", "milk until December 24, 2027, eggs", ["milk | - | - | 2027-12-24", "eggs | - | - | -"]],
    // A year after the day's pause, before an "and".
    [
      "en",
      "cream until December 28, 2027 and butter",
      ["cream | - | - | 2027-12-28", "butter | - | - | -"],
    ],
    [
      "nl",
      "room tot 28 december 2027 en boter",
      ["room | - | - | 2027-12-28", "boter | - | - | -"],
    ],
    [
      "de-formal",
      "Sahne bis 28. Dezember 2027 und Butter",
      ["Sahne | - | - | 2027-12-28", "Butter | - | - | -"],
    ],
    [
      "fr",
      "crème jusqu'au 28 décembre 2027 et beurre",
      ["crème | - | - | 2027-12-28", "beurre | - | - | -"],
    ],
    [
      "es",
      "nata hasta el 28 de diciembre de 2027 y mantequilla",
      ["nata | - | - | 2027-12-28", "mantequilla | - | - | -"],
    ],
    // Lead-ins up to and including the day.
    ["nl", "melk houdbaar tot en met vrijdag", ["melk | - | - | 2026-12-18"]],
    ["nl", "melk ten minste houdbaar tot en met vrijdag", ["melk | - | - | 2026-12-18"]],
    ["nl", "melk te gebruiken tot en met vrijdag", ["melk | - | - | 2026-12-18"]],
    ["da", "mælk holdbar til og med fredag", ["mælk | - | - | 2026-12-18"]],
    ["no", "melk holdbar til og med fredag", ["melk | - | - | 2026-12-18"]],
    ["sv", "mjölk hållbar till och med fredag", ["mjölk | - | - | 2026-12-18"]],
    // Persian digits before a percent sign.
    ["en", "۲ % milk", ["2% milk | - | - | -"]],
    ["en", "milk until Friday, the 25th", ["milk | - | - | 2026-12-25"]],
    ["nl", "melk tot vrijdag, 25 december", ["melk | - | - | 2026-12-25"]],
    ["de-formal", "Käse bis Freitag, den 25. Dezember", ["Käse | - | - | 2026-12-25"]],
    // A weekday after a word like "next" or before one stays in the name.
    ["en", "milk next Friday", ["milk next Friday | - | - | -"]],
    ["nl", "melk volgende vrijdag", ["melk volgende vrijdag | - | - | -"]],
    ["de-formal", "Milch nächsten Freitag", ["Milch nächsten Freitag | - | - | -"]],
    ["es", "leche el próximo viernes", ["leche el próximo viernes | - | - | -"]],
    ["es", "leche viernes próximo", ["leche viernes próximo | - | - | -"]],
    ["fr", "lait vendredi prochain", ["lait vendredi prochain | - | - | -"]],
    // Portuguese short weekdays only after a lead-in.
    ["pt-BR", "carne de segunda", ["carne de segunda | - | - | -"]],
    ["pt-BR", "leite segunda", ["leite segunda | - | - | -"]],
    ["pt-BR", "leite sexta-feira", ["leite | - | - | 2026-12-18"]],
    // Lead-ins with an "and" in them.
    [
      "nl",
      "melk tot en met 2 januari en brood",
      ["melk | - | - | 2027-01-02", "brood | - | - | -"],
    ],
    ["da", "mælk til og med fredag og brød", ["mælk | - | - | 2026-12-18", "brød | - | - | -"]],
    ["no", "melk til og med fredag", ["melk | - | - | 2026-12-18"]],
    [
      "sv",
      "mjölk till och med fredag och bröd",
      ["mjölk | - | - | 2026-12-18", "bröd | - | - | -"],
    ],
    // A day number with a leading zero, Arabic-Indic digits.
    ["en", "milk until 02 January", ["milk | - | - | 2027-01-02"]],
    ["nl", "melk tot 02 januari", ["melk | - | - | 2027-01-02"]],
    ["ar", "حليب حتى ٢٤ ديسمبر", ["حليب | - | - | 2026-12-24"]],
    // Languages without lead-ins keep every day in the name.
    ["fi", "maito perjantaina", ["maito perjantaina | - | - | -"]],
    ["ko", "우유 금요일", ["우유 금요일 | - | - | -"]],
  ])("%s: %s", (locale, said, rows) => {
    expect(read(said, locale)).toEqual(rows);
  });

  it.each<[string, string, string]>([
    // Of the pauses beside a hesitation one stays.
    ["en", "uh milk, um, bread erm and eggs", "milk, bread and eggs"],
    ["en", "two, uh, eggs", "two, eggs"],
    ["en", "two uh, eggs, bread", "two, eggs, bread"],
    ["en", "milk, uh... eggs", "milk, eggs"],
    ["en", "Milk uh. Eggs", "Milk. Eggs"],
    ["en", "um", ""],
    // Real words of the language stay.
    ["en", "a loaf of bread", "a loaf of bread"],
    ["nl", "uhm melk en eh er zijn eieren", "melk en er zijn eieren"],
    ["de-formal", "äh Milch, uhm, eh nur uh Brot", "Milch, eh nur Brot"],
    ["pt-BR", "hum uh um uhm eh leite", "um leite"],
    ["fr", "euh uh uhm eh du lait", "eh du lait"],
    ["es", "eh uh leche uhm em pan", "leche pan"],
    ["it", "ehm uh uhm eh latte", "latte"],
    ["da", "øh uh uhm eh mælk", "mælk"],
    ["no", "øhm uh uhm eh melk", "melk"],
    ["sv", "öh uh uhm eh mjölk", "mjölk"],
    ["fi", "öö uh uhm eh maito", "maito"],
    ["pl", "yyy uh uhm eh mleko", "mleko"],
    ["cs", "ehm uh uhm eh mléko", "mléko"],
    ["hu", "ööö uh uhm eh tej", "tej"],
    ["ru", "эм молоко", "молоко"],
    ["uk", "ем молоко", "молоко"],
    ["bg", "ъм мляко", "мляко"],
    ["ar", "امم حليب", "حليب"],
    ["ko", "음 우유", "우유"],
  ])("%s: drops the hesitations of %s", (locale, said, left) => {
    expect(withoutHesitations(said, locale)).toBe(left);
  });

  it.each<[string, string, string[]]>([
    ["en", "two, uh, eggs", ["eggs | 2 | - | -"]],
    ["en", "two litres, uh, milk", ["milk | 2 | liter | -"]],
    ["en", "two, three onions", ["two | - | - | -", "onions | 3 | - | -"]],
    ["en", "milk until, uh, Friday", ["milk | - | - | 2026-12-18"]],
    ["en", "milk until December, uh, 24", ["milk | - | - | 2026-12-24"]],
    ["en", "milk 2 litres, uh, eggs", ["milk | 2 | liter | -", "eggs | - | - | -"]],
    ["en", "two eggs, hm, three onions", ["eggs | 2 | - | -", "onions | 3 | - | -"]],
  ])("%s: a hesitation between commas moves nothing in %s", (locale, said, rows) => {
    expect(read(said, locale)).toEqual(rows);
  });

  it("reads a piece of a phrase unsplit at and, no amount over its pause", () => {
    const piece = (said: string) =>
      rowsOf(readSpokenPhrase(said, "en", units, { now, piece: true }).rows);

    expect(piece("macaroni and cheese until Friday")).toEqual([
      "macaroni and cheese | - | - | 2026-12-18",
    ]);
    expect(piece("milk, bread")).toHaveLength(2);
    expect(piece("2 litres, eggs")).toHaveLength(2);
    expect(piece("milk until December, 24 eggs")).toHaveLength(2);
  });

  it.each([
    ["en", "until"],
    ["nl", "tot"],
    ["de-formal", "bis"],
    ["fr", "jusqu'au"],
    ["es", "hasta el"],
    ["it", "fino al"],
    ["pt-BR", "até"],
    ["da", "til"],
    ["no", "til"],
    ["sv", "till"],
    ["pl", "do"],
    ["cs", "do"],
    ["ru", "до"],
    ["uk", "до"],
    ["bg", "до"],
    ["ar", "حتى"],
  ])("%s: reads every day of the coming year after %s", (locale, until) => {
    const known = calendarOf(locale, units, now);
    const said = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });

    for (let k = 0; k < 365; k++) {
      const date = addDays(now, k);
      const phrase = `x ${until} ${said.format(date)}`;

      expect([
        phrase,
        ...rowsOf(readSpokenPhrase(phrase, locale, units, { now, known }).rows),
      ]).toEqual([phrase, `x | - | - | ${dateKey(date)}`]);
    }
  });

  it.each<[string, string]>([
    // Each word with the place of its row, a half longer said than written.
    ["un kilo et demi de beurre et un pain", "0 0 0 0 0 0 0 1 1"],
    ["un pain, jusqu'à vendredi, et un kilo de lait", "0 0 0 0 0 1 1 1 1"],
    ["et lait", "- 0"],
  ])("fr: says which row each word of %s was read into", (said, marked) => {
    const { words } = readSpokenPhrase(said, "fr", units, { now });

    expect(words.map(({ row }) => row ?? "-").join(" ")).toBe(marked);
  });

  it("drops hesitations from the rows", () => {
    expect(read("uh milk um and eh two eggs", "en")).toEqual([
      "milk | - | - | -",
      "eggs | 2 | - | -",
    ]);
  });
});

describe("readSpokenGroceries", () => {
  const withoutRepeat = (part: string) =>
    parseRecurrence(part, recurrence as RecurrenceConfig).cleanText;
  const groceries = (said: string, locale: string) => {
    const { rows, words } = readSpokenGroceries(said, locale, units, withoutRepeat, now);

    expect(rows.every(({ expiryDate }) => expiryDate === null)).toBe(true);

    return {
      rows: rowsOf(rows).map((row) => row.replace(/ \| -$/, "")),
      unused: words.flatMap(({ word, row }) => (row === null ? [word] : [])).join(" "),
    };
  };

  it.each<[string, string, string[], string]>([
    // A repeat goes whole, its number never the amount.
    ["en", "milk every week", ["milk | - | -"], "every week"],
    ["en", "milk every 2 weeks", ["milk | - | -"], "every 2 weeks"],
    ["en", "two litres of milk every two weeks", ["milk | 2 | liter"], "every two weeks"],
    ["en", "milk every Friday and six eggs", ["milk | - | -", "eggs | 6 | -"], "every Friday"],
    ["en", "milk, every week", ["milk | - | -"], "every week"],
    ["nl", "elke week melk en twee broden", ["melk | - | -", "broden | 2 | -"], "elke week"],
    // A day goes with its lead-in, or both stay.
    ["en", "milk until Friday", ["milk | - | -"], "until Friday"],
    ["en", "milk, until Friday, and eggs", ["milk | - | -", "eggs | - | -"], "until Friday, and"],
    ["en", "milk and bread for Friday", ["milk | - | -", "bread for Friday | - | -"], ""],
    ["en", "milk for Friday's dinner", ["milk for Friday's dinner | - | -"], ""],
    ["en", "bread for 18-12-2026", ["bread for 18-12-2026 | - | -"], ""],
    ["en", "milk until 12/18/2026", ["milk | - | -"], "until 12/18/2026"],
    ["en", "milk every week until Friday", ["milk | - | -"], "every week until Friday"],
    ["en", "milk until Friday every week", ["milk | - | -"], "until Friday every week"],
    [
      "en",
      "milk until Friday and bread until Friday",
      ["milk | - | -", "bread | - | -"],
      "until Friday until Friday",
    ],
    ["en", "two packs of butter and an egg", ["butter | 2 | pack", "egg | 1 | -"], ""],
    // A number inside the words is no amount: the piece stays as said.
    ["nl", "melk om de 2 weken", ["melk om de 2 weken | - | -"], ""],
    ["en", "eggs in 2 weeks please", ["eggs in 2 weeks please | - | -"], ""],
    ["en", "2 milk", ["milk | 2 | -"], ""],
    ["en", "milk 2 liters", ["milk | 2 | liter"], ""],
    ["en", "milk 2", ["milk | 2 | -"], ""],
    ["en", "two bottles of milk", ["milk | 2 | bottle"], ""],
    ["en", "half a kilo of 5 spice", ["half a kilo of 5 spice | - | -"], ""],
    ["en", "milk 1 1/2 liters", ["milk | 1.5 | liter"], ""],
    // Of two foods run together, or an offer, no number is given to either.
    ...[
      ["en", "two eggs 500 grams flour"],
      ["en", "two eggs 500g flour"],
      ["en", "two apples 3 pears"],
      ["nl", "een brood 2 liter melk"],
      ["de-formal", "ein Brot 2 Liter Milch"],
      ["en", "two for 1 cola"],
      ["en", "2 for 1 cola"],
      ["en", "two for one cola"],
      ["en", "2 or 3 eggs"],
      ["en", "a 2 liter bottle of milk"],
      ["en", "two eggs 500 grams"],
      ["en", "pack of 500 cola"],
      ["nl", "een brood een melk"],
    ].map(([locale, said]): [string, string, string[], string] => [
      locale!,
      said!,
      [`${said} | - | -`],
      "",
    ]),
    ["en", "two litres of 2% milk", ["2% milk | 2 | liter"], ""],
    ["en", "7up", ["7up | - | -"], ""],
    ["en", "cola x2", ["cola | 2 | -"], ""],
    // Nothing to add.
    ["en", "every week", [], "every week"],
  ])("%s: reads %s without a repeat or a day half removed", (locale, said, rows, unused) => {
    expect(groceries(said, locale)).toEqual({ rows, unused });
  });
});
