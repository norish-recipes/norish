import { afterEach, describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { SpokenFood } from "@norish/shared/lib/spoken-pantry";
import defaultUnits from "@norish/config/units.default.json";
import {
  checkSpokenFoods,
  readSpokenPhrase,
  SPOKEN_CALENDAR_DAYS,
  spokenCalendar,
} from "@norish/shared/lib/spoken-pantry";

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

  it("keeps a percentage with its number in the name, also with a space before its sign", () => {
    expect(read("2% milk and six eggs", "en")).toEqual([food("2% milk"), food("eggs", 6)]);
    expect(read("2 % milk and six eggs", "en")).toEqual([food("2% milk"), food("eggs", 6)]);
  });

  it("reads no amount from a date in digits the field doesn't read as the date", () => {
    expect(read("milk 18.12.", "en")).toEqual([food("milk 18.12.")]);
    expect(read("Milch bis 18.12.", "de-formal")).toEqual([food("Milch bis 18.12.")]);
    expect(read("milk 18.12.2026", "en")).toEqual([food("milk 18.12.2026")]);
    expect(read("milk 2026-12-18", "en")).toEqual([food("milk 2026-12-18")]);
    expect(read("2 litres of milk until 18/12", "en")).toEqual([
      food("milk until 18/12", 2, "liter"),
    ]);
    expect(read("1/2 cup flour", "en")).toEqual([food("flour", 0.5, "cup")]);
  });

  it("keeps a day's point before its month in one part, where the language writes one", () => {
    expect(read("Milch bis 18. Dezember", "de-formal")).toEqual([food("Milch bis 18. Dezember")]);
    expect(read("mléko do 18. prosince", "cs")).toEqual([food("mléko do 18. prosince")]);
    expect(read("Eier 6. Milch", "de-formal")).toEqual([food("Eier", 6), food("Milch")]);
    expect(read("milk 6. December", "en")).toHaveLength(2);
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

describe("spokenCalendar", () => {
  const zone = process.env.TZ;

  afterEach(() => {
    process.env.TZ = zone;
  });

  it("lists two weeks in the app's language, today marked, across a month's and a year's end", () => {
    const { days, calendar } = spokenCalendar(new Date(2026, 11, 25, 12), "en-US");
    const lines = calendar.split("\n");

    expect(days[0]).toEqual({ date: "2026-12-25", weekday: "Friday" });
    expect(lines).toHaveLength(SPOKEN_CALENDAR_DAYS);
    expect(lines[0]).toBe("Friday, December 25 (today): 2026-12-25");
    expect(lines[7]).toBe("Friday, January 1: 2027-01-01");
    expect(lines.at(-1)).toBe("Thursday, January 7: 2027-01-07");
  });

  it("names the days in Dutch and German", () => {
    const first = (locale: string) =>
      spokenCalendar(new Date(2026, 1, 27, 12), locale)
        .calendar.split("\n")
        .slice(0, 3);

    expect(first("nl")).toEqual([
      "vrijdag 27 februari (today): 2026-02-27",
      "zaterdag 28 februari: 2026-02-28",
      "zondag 1 maart: 2026-03-01",
    ]);
    expect(first("de-informal")[2]).toBe("Sonntag, 1. März: 2026-03-01");
  });

  it("starts on the device's own day, whatever the time in UTC", () => {
    const instant = new Date("2026-12-16T23:30:00Z");

    process.env.TZ = "Europe/Amsterdam";
    expect(spokenCalendar(instant, "en").days[0]?.date).toBe("2026-12-17");
    process.env.TZ = "America/New_York";
    expect(spokenCalendar(instant, "en").days[0]?.date).toBe("2026-12-16");
    // Daylight saving ends inside the two weeks: no day is lost or doubled.
    const dates = spokenCalendar(new Date(2026, 9, 20, 0, 30), "en").days.map((day) => day.date);

    expect(new Set(dates).size).toBe(SPOKEN_CALENDAR_DAYS);
    expect(dates.at(-1)).toBe("2026-11-02");
  });
});

describe("checkSpokenFoods", () => {
  // Wednesday 16 December 2026, and Friday 18.
  const on = (day: number, locale: string) =>
    spokenCalendar(new Date(2026, 11, day, 12), locale).days;
  const check = (foods: SpokenFood[], said: string, locale: string, day = 16) =>
    checkSpokenFoods(foods, said, on(day, locale), units, locale)?.map(
      (row) => `${row.name} ${row.amount ?? "-"} ${row.unit ?? "-"} ${row.expiryDate ?? "-"}`
    ) ?? null;
  const spec = "two litres of milk best before Friday, a loaf of bread and six eggs";
  const specRows = ["milk 2 liter 2026-12-18", "bread 1 - -", "eggs 6 - -"];
  const nlSpec = "twee liter melk tot vrijdag, een brood en zes eieren";
  const nlRows = ["melk 2 liter 2026-12-18", "brood 1 - -", "eieren 6 - -"];
  const f = (food: string, date?: string): SpokenFood => (date ? { food, date } : { food });

  it.each<[string, string, SpokenFood[], string[] | null]>([
    // The spec's phrase: a weekday alone is dated by the code, whatever date the model gave.
    ["en", spec, [f("milk", "2026-12-17"), f("bread"), f("eggs")], specRows],
    ["en", spec, [f("milk"), f("bread"), f("eggs")], specRows],
    ["en", spec, [f("milk", "2026-12-18"), f("bread"), f("eggs")], specRows],
    ["nl", nlSpec, [f("melk", "2026-12-19"), f("brood"), f("eieren")], nlRows],
    ["nl", nlSpec, [f("melk"), f("brood"), f("eieren")], nlRows],
    ["nl", nlSpec, [f("melk", "2026-12-18"), f("brood"), f("eieren")], nlRows],
    // Amount and unit as the plain reading takes them, before the name or right after it.
    ["en", "a dozen eggs", [f("eggs")], ["eggs 1 dozen -"]],
    ["en", "500g flour", [f("flour")], ["flour 500 gram -"]],
    ["en", "milk 2 litres", [f("milk")], ["milk 2 liter -"]],
    ["en", "milk 2 litres until Friday", [f("milk")], ["milk 2 liter 2026-12-18"]],
    [
      "de",
      "zwei Liter Milch und 500 Gramm Mehl",
      [f("Milch"), f("Mehl")],
      ["Milch 2 liter -", "Mehl 500 gram -"],
    ],
    ["fr", "deux litres de lait jusqu'à vendredi", [f("lait")], ["lait 2 liter 2026-12-18"]],
    [
      "nl",
      "anderhalve liter melk tot morgen",
      [f("melk", "2026-12-18")],
      ["melk 1.5 liter 2026-12-17"],
    ],
    [
      "nl",
      "een pak rijst en vier tomaten",
      [f("rijst"), f("tomaten")],
      ["rijst 1 pack -", "tomaten 4 - -"],
    ],
    ["nl", "twee peren", [f("peren")], ["peren 2 - -"]],
    ["es", "dos litros de leche y pan", [f("leche"), f("pan")], ["leche 2 liter -", "pan - - -"]],
    ["cs", "mléko a chléb", [f("mléko"), f("chléb")], ["mléko - - -", "chléb - - -"]],
    ["en", "2% milk", [f("2% milk")], ["2% milk - - -"]],
    // Names by place: an "and" inside one, or two foods of one part.
    ["en", "macaroni and cheese", [f("macaroni and cheese")], ["macaroni and cheese - - -"]],
    [
      "en",
      "green apples and green beans",
      [f("green apples"), f("green beans")],
      ["green apples - - -", "green beans - - -"],
    ],
    [
      "nl",
      "macaroni met kaas en twee uien",
      [f("macaroni met kaas"), f("uien")],
      ["macaroni met kaas - - -", "uien 2 - -"],
    ],
    [
      "en",
      "milk best before friday two eggs",
      [f("milk"), f("eggs")],
      ["milk - - 2026-12-18", "eggs 2 - -"],
    ],
    [
      "en",
      "milk until Friday bread",
      [f("milk"), f("bread")],
      ["milk - - 2026-12-18", "bread - - -"],
    ],
    [
      "nl",
      "melk tot morgen en kaas tot vrijdag",
      [f("melk"), f("kaas")],
      ["melk - - 2026-12-17", "kaas - - 2026-12-18"],
    ],
    // Relative days and weekdays from the calendar.
    ["en", "butter best before tomorrow", [f("butter", "2026-12-18")], ["butter - - 2026-12-17"]],
    ["en", "yoghurt until the day after tomorrow", [f("yoghurt")], ["yoghurt - - 2026-12-18"]],
    ["en", "milk in 3 days", [f("milk")], ["milk - - 2026-12-19"]],
    ["de", "Milch bis übermorgen", [f("Milch")], ["Milch - - 2026-12-18"]],
    ["fr", "du lait pour après-demain", [f("lait")], ["lait - - 2026-12-18"]],
    ["fr", "du lait jusqu'à vendredi", [f("lait", "2026-12-25")], ["lait - - 2026-12-18"]],
    ["es", "leche hasta el viernes", [f("leche")], ["leche - - 2026-12-18"]],
    // A number, month, year or "next" only where the model's date agrees with each.
    [
      "en",
      "yoghurt until the 24th of December",
      [f("yoghurt", "2026-12-24")],
      ["yoghurt - - 2026-12-24"],
    ],
    ["en", "yoghurt until the 24th of December", [f("yoghurt", "2026-12-25")], null],
    ["en", "yoghurt until the 24th of December", [f("yoghurt")], null],
    ["en", "milk until Friday the 25th", [f("milk", "2026-12-25")], ["milk - - 2026-12-25"]],
    [
      "en",
      "milk best before Friday 25 December",
      [f("milk", "2026-12-25")],
      ["milk - - 2026-12-25"],
    ],
    ["en", "milk until next Friday", [f("milk", "2026-12-25")], ["milk - - 2026-12-25"]],
    ["en", "milk use by the 20th", [f("milk", "2026-12-21")], null],
    ["en", "milk until the 24th", [f("milk")], null],
    ["nl", "kaas tot 23 december", [f("kaas", "2026-12-23")], ["kaas - - 2026-12-23"]],
    ["nl", "melk tot de 20e", [f("melk", "2026-12-20")], ["melk - - 2026-12-20"]],
    ["nl", "melk tot de 15e", [f("melk", "2026-12-15")], null],
    ["nl", "melk tot 24 december 2027", [f("melk", "2027-12-24")], ["melk - - 2027-12-24"]],
    ["nl", "melk tot 24 december 2027", [f("melk", "2026-12-24")], null],
    [
      "nl",
      "drie peren en een zak aardappelen tot volgende week maandag",
      [f("peren"), f("aardappelen", "2026-12-21")],
      ["peren 3 - -", "aardappelen 1 bag 2026-12-21"],
    ],
    [
      "nl",
      "drie peren en een zak aardappelen tot volgende week maandag",
      [f("peren"), f("aardappelen")],
      null,
    ],
    ["de", "Milch bis 18. Dezember", [f("Milch", "2026-12-18")], ["Milch - - 2026-12-18"]],
    ["cs", "mléko do 18. prosince", [f("mléko", "2026-12-18")], ["mléko - - 2026-12-18"]],
    ["es", "leche hasta el 24 de diciembre", [f("leche", "2026-12-24")], ["leche - - 2026-12-24"]],
    ["fr", "du lait jusqu'au vendredi 25 décembre", [f("lait", "2026-12-18")], null],
    ["en", "milk tomorrow or Friday", [f("milk")], null],
    // A date with no day said: ignored, unless the words after the name hold a number.
    ["en", "milk", [f("milk", "2026-12-18")], ["milk - - -"]],
    ["de", "Milch bald", [f("Milch", "2026-12-20")], ["Milch - - -"]],
    ["en", "milk 2 litres", [f("milk", "2026-12-18")], null],
    // Foods lost, doubled, joined, out of order or not said.
    ["en", "milk and bread", [f("milk")], null],
    ["en", "milk and bread", [f("milk bread")], null],
    ["en", "milk and bread", [f("milk"), f("milk"), f("bread")], null],
    ["nl", "melk en brood", [f("brood"), f("melk")], null],
    ["en", "milk and bread", [f("milk"), f("butter")], null],
    ["en", "milk and some stuff", [f("milk")], null],
    ["en", "green apples and green beans", [f("green apples")], null],
    ["de", "Milch, Brot", [f("Milch Brot")], null],
    ["nl", "macaroni met kaas en twee uien", [f("macaroni met kaas en twee uien")], null],
    ["en", "milk", [], null],
    ["en", "milk", [f("  ")], null],
    ["en", "x".repeat(101), [f("x".repeat(101))], null],
    // A number or day word no food explains.
    ["en", "two 500g bags of flour", [f("flour")], null],
    ["en", "milk, 2 litres", [f("milk")], null],
    ["en", "10000000 milk", [f("milk")], null],
    ["de", "Milch bis Freitag den 25", [f("Milch")], null],
    // A part with a day and no food is the day of the food right before it, the last of several.
    ["en", "Milk, best before Friday", [f("milk")], ["milk - - 2026-12-18"]],
    ["nl", "melk, houdbaar tot vrijdag", [f("melk")], ["melk - - 2026-12-18"]],
    [
      "en",
      "milk and eggs, best before Friday",
      [f("milk"), f("eggs")],
      ["milk - - -", "eggs - - 2026-12-18"],
    ],
    ["en", "milk 2 litres, until Friday", [f("milk")], ["milk 2 liter 2026-12-18"]],
    ["en", "milk until Friday, best before Saturday", [f("milk")], null],
    ["en", "milk, two best before Friday", [f("milk")], null],
    ["en", "milk, Friday or so", [f("milk")], null],
    ["en", "best before Friday, milk", [f("milk")], null],
    ["de", "bis Freitag die Milch", [f("Milch")], null],
    ["en", "milk, until Friday bread", [f("milk"), f("bread")], null],
    ["en", "milk until Friday then two eggs", [f("milk")], null],
    ["en", "eggs six and milk", [f("eggs"), f("milk")], null],
    ["en", "2% milk", [f("milk")], null],
    // A date in digits anywhere.
    ["en", "milk until 18.12.2026", [f("milk", "2026-12-18")], null],
    ["de", "Milch bis 18.12.", [f("Milch", "2026-12-18")], null],
    ["en", "milk until 18/12", [f("milk", "2026-12-18")], null],
    ["en", "milk 2026-12-18 and eggs", [f("milk", "2026-12-18"), f("eggs")], null],
    // A number with a unit is the amount, not the day.
    [
      "en",
      "milk 18 litres December 18",
      [f("milk", "2026-12-18")],
      ["milk 18 liter 2026-12-18"],
    ],
    // A day number in letters isn't read: a month needs its day in digits.
    ["en", "milk until the twenty fifth of December", [f("milk", "2026-12-25")], null],
    ["nl", "melk tot vijfentwintigste december", [f("melk", "2026-12-25")], null],
    ["de", "Milch bis fünfundzwanzigsten Dezember", [f("Milch", "2026-12-25")], null],
    ["en", "milk until December", [f("milk", "2026-12-31")], null],
    // "next" and a weekday alone: a day of the two weeks.
    ["en", "milk until next Friday", [f("milk", "2027-12-24")], null],
    // A name with its amount or a day in it. "Friday pizza" too: no word tells a dish named
    // after a day from a pizza dated Friday. A word that only holds a day's letters is a name.
    ["en", "two eggs", [f("two eggs")], null],
    ["en", "a loaf of bread", [f("a loaf of bread")], null],
    ["en", "milk until Friday", [f("milk until Friday")], null],
    ["en", "milk tomorrow", [f("milk tomorrow")], null],
    ["en", "milk December 24", [f("milk December", "2026-12-24")], null],
    ["en", "Friday pizza", [f("Friday pizza")], null],
    ["en", "Friday pizza", [f("pizza")], null],
    ["en", "sundried tomatoes", [f("sundried tomatoes")], ["sundried tomatoes - - -"]],
    ["en", "sun-dried tomatoes", [f("sun-dried tomatoes")], ["sun-dried tomatoes - - -"]],
    // Weekdays of two words.
    ["pt-BR", "leite até sexta-feira", [f("leite")], ["leite - - 2026-12-18"]],
    ["pt-BR", "leite até segunda feira", [f("leite")], ["leite - - 2026-12-21"]],
    // A space before a percent sign.
    ["en", "2 % milk", [f("2 % milk")], ["2% milk - - -"]],
    ["en", "2 % milk", [f("2% milk")], ["2% milk - - -"]],
  ])("%s: %s, %j", (locale, said, foods, rows) => {
    expect(check(foods, said, locale)).toEqual(rows);
  });

  // Every app language: its milk, its "until" and the weekday as Intl writes it.
  it.each([
    ["ar", "حليب حتى"],
    ["bg", "мляко до"],
    ["cs", "mléko na"],
    ["da", "mælk til"],
    ["de-formal", "Milch bis"],
    ["de-informal", "Milch bis"],
    ["en", "milk until"],
    ["es", "leche hasta el"],
    ["fi", "maito viimeinen käyttöpäivä"],
    ["fr", "lait jusqu'à"],
    ["it", "latte fino a"],
    ["ko", "우유 유통기한"],
    ["nl", "melk tot"],
    ["no", "melk til"],
    ["pl", "mleko na"],
    ["pt-BR", "leite até"],
    ["ru", "молоко срок годности"],
    ["sv", "mjölk till"],
    ["uk", "молоко термін придатності"],
  ])("%s: %s Friday", (locale, words) => {
    const friday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(
      new Date(2026, 11, 18, 12)
    );
    const milk = words.split(" ")[0]!;

    expect(check([f(milk, "2026-12-25")], `${words} ${friday}`, locale)).toEqual([
      `${milk} - - 2026-12-18`,
    ]);
  });

  it("takes next Friday on a Friday as a week on, not today", () => {
    const said = "milk until next Friday";

    expect(check([f("milk", "2026-12-18")], said, "en", 18)).toBeNull();
    expect(check([f("milk", "2026-12-25")], said, "en", 18)).toEqual(["milk - - 2026-12-25"]);
  });
});
