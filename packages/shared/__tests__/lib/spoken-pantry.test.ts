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
/** An answer as the model gave it before it named only foods and days: the rest is not read. */
type Answer = SpokenFood & { amount?: number; unit?: string };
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
  // Wednesday 16 and Friday 18 December 2026.
  const on16 = (locale: string) => spokenCalendar(new Date(2026, 11, 16, 12), locale).days;
  const on18 = (locale: string) => spokenCalendar(new Date(2026, 11, 18, 12), locale).days;
  const check = (foods: Answer[], said: string, locale = "en", days = on16(locale)) =>
    checkSpokenFoods(foods, said, days, units, locale)?.map(
      (row) => `${row.name} ${row.amount ?? "-"} ${row.unit ?? "-"} ${row.expiryDate ?? "-"}`
    ) ?? null;
  const spec = "two litres of milk best before Friday, a loaf of bread and six eggs";

  it.each<[string, string, string, Answer[], string[] | null]>([
    // Right: taken, with the amount, unit and date as said.
    [
      "the spec's phrase",
      "en",
      spec,
      [
        { food: "milk", amount: 2, unit: "litres", when: "Friday", date: "2026-12-17" },
        { food: "bread", amount: 1, unit: "loaf" },
        { food: "eggs", amount: 6 },
      ],
      ["milk 2 liter 2026-12-18", "bread 1 - -", "eggs 6 - -"],
    ],
    [
      "the spec's phrase in Dutch",
      "nl",
      "twee liter melk tot vrijdag, een brood en zes eieren",
      [
        { food: "melk", amount: 2, unit: "liter", when: "vrijdag", date: "2026-12-19" },
        { food: "brood", amount: 1 },
        { food: "eieren", amount: 6 },
      ],
      ["melk 2 liter 2026-12-18", "brood 1 - -", "eieren 6 - -"],
    ],
    [
      "one food holding an and",
      "en",
      "macaroni and cheese",
      [{ food: "macaroni and cheese" }],
      ["macaroni and cheese - - -"],
    ],
    [
      "a dozen, the model's amount",
      "en",
      "a dozen eggs",
      [{ food: "eggs", amount: 12 }],
      ["eggs 1 dozen -"],
    ],
    [
      "a number said over the model's",
      "de",
      "zwei Liter Milch",
      [{ food: "Milch", amount: 20, unit: "Liter" }],
      ["Milch 2 liter -"],
    ],
    [
      "a number said where the model gave none",
      "fr",
      "deux litres de lait",
      [{ food: "lait", unit: "litres" }],
      ["lait 2 liter -"],
    ],
    [
      "a half",
      "nl",
      "anderhalve liter melk",
      [{ food: "melk", amount: 1, unit: "liter" }],
      ["melk 1.5 liter -"],
    ],
    ["a food as said, plural", "nl", "twee peren", [{ food: "peren", amount: 2 }], ["peren 2 - -"]],
    [
      "tomorrow, whatever date the model gave",
      "en",
      "milk until tomorrow",
      [{ food: "milk", when: "tomorrow", date: "2026-12-16" }],
      ["milk - - 2026-12-17"],
    ],
    [
      "the day after tomorrow in German",
      "de",
      "Milch bis übermorgen",
      [{ food: "Milch", when: "übermorgen" }],
      ["Milch - - 2026-12-18"],
    ],
    [
      "après-demain",
      "fr",
      "du lait pour après-demain",
      [{ food: "lait", when: "après-demain" }],
      ["lait - - 2026-12-18"],
    ],
    [
      "a weekday alone, the first from today",
      "fr",
      "du lait jusqu'à vendredi",
      [{ food: "lait", when: "vendredi", date: "2026-12-25" }],
      ["lait - - 2026-12-18"],
    ],
    [
      "a day and month that agree",
      "en",
      "milk best before Friday 25 December",
      [{ food: "milk", when: "Friday 25 December", date: "2026-12-25" }],
      ["milk - - 2026-12-25"],
    ],
    [
      "next Friday on a Friday",
      "en",
      "milk until next Friday",
      [{ food: "milk", when: "next Friday", date: "2026-12-25" }],
      ["milk - - 2026-12-25"],
    ],
    [
      "a day number",
      "nl",
      "melk tot de 20e",
      [{ food: "melk", when: "de 20e", date: "2026-12-20" }],
      ["melk - - 2026-12-20"],
    ],
    [
      "a unit after the article",
      "nl",
      "een pak rijst en vier tomaten",
      [
        { food: "rijst", amount: 1, unit: "pak" },
        { food: "tomaten", amount: 4 },
      ],
      ["rijst 1 pack -", "tomaten 4 - -"],
    ],
    [
      "a unit inside the number",
      "en",
      "500g flour",
      [{ food: "flour", amount: 500, unit: "g" }],
      ["flour 500 gram -"],
    ],
    [
      "a day before the food",
      "de",
      "bis Freitag die Milch",
      [{ food: "Milch", when: "Freitag" }],
      ["Milch - - 2026-12-18"],
    ],
    // Wrong: the plain rows stay.
    ["a food left out", "en", "milk and bread", [{ food: "milk" }], null],
    ["two foods joined", "en", "milk and bread", [{ food: "milk bread" }], null],
    [
      "a food twice",
      "en",
      "milk and bread",
      [{ food: "milk" }, { food: "milk" }, { food: "bread" }],
      null,
    ],
    ["foods out of order", "nl", "melk en brood", [{ food: "brood" }, { food: "melk" }], null],
    ["a food not said", "en", "milk and bread", [{ food: "milk" }, { food: "butter" }], null],
    ["something said that is no food", "en", "milk and some stuff", [{ food: "milk" }], null],
    [
      "a unit not said",
      "de",
      "zwei Liter Milch",
      [{ food: "Milch", amount: 2, unit: "Kilo" }],
      ["Milch 2 liter -"],
    ],
    [
      "a unit past what a typed add takes",
      "en",
      `two ${"l".repeat(101)} milk`,
      [{ food: "milk", amount: 2, unit: "l".repeat(101) }],
      ["milk 2 - -"],
    ],
    [
      "another food's day",
      "en",
      spec,
      [
        { food: "milk", amount: 2, unit: "litres", when: "Friday" },
        { food: "bread", when: "Friday", date: "2026-12-18" },
        { food: "eggs", amount: 6 },
      ],
      null,
    ],
    [
      "a day number the date disagrees with",
      "en",
      "milk use by the 20th",
      [{ food: "milk", when: "the 20th", date: "2026-12-21" }],
      null,
    ],
    [
      "a day and month the date disagrees with",
      "fr",
      "du lait jusqu'au vendredi 25 décembre",
      [{ food: "lait", when: "vendredi 25 décembre", date: "2026-12-18" }],
      null,
    ],
    ["a date nobody said", "en", "milk", [{ food: "milk", date: "2026-12-18" }], null],
    [
      "another food's number as its amount",
      "nl",
      "een pak rijst en vier tomaten",
      [{ food: "rijst", amount: 4 }, { food: "tomaten" }],
      ["rijst 1 pack -", "tomaten 4 - -"],
    ],
    [
      "a unit word not after an amount",
      "nl",
      "yoghurt tot morgen",
      [{ food: "yoghurt", unit: "tot", when: "morgen" }],
      ["yoghurt - - 2026-12-17"],
    ],
    [
      "the food's own word as its unit",
      "nl",
      "vier tomaten",
      [{ food: "tomaten", amount: 4, unit: "tomaten" }],
      ["tomaten 4 - -"],
    ],
    [
      "a day for a food said without one",
      "en",
      "three apples and a bag of rice",
      [
        { food: "apples", amount: 3 },
        { food: "rice", unit: "bag", when: "Wednesday, December 16", date: "2026-12-16" },
      ],
      null,
    ],
    ["a day not said", "en", "milk", [{ food: "milk", when: "Monday", date: "2026-12-21" }], null],
    [
      "a day that names no date",
      "de",
      "Milch bald",
      [{ food: "Milch", when: "bald", date: "2026-12-20" }],
      null,
    ],
    [
      "a date before today",
      "nl",
      "melk tot de 15e",
      [{ food: "melk", when: "de 15e", date: "2026-12-15" }],
      null,
    ],
    ["no foods", "en", "milk", [], null],
  ])("%s (%s)", (_, locale, said, foods, rows) => {
    expect(check(foods, said, locale)).toEqual(rows);
  });

  it.each<[string, string, string, Answer[], string[] | null]>([
    // Each name is a run of the words said, by place; every part said is a food's or a day's.
    [
      "a food said in two parts left out",
      "en",
      "green apples and green beans",
      [{ food: "green apples" }],
      null,
    ],
    [
      "two foods with one word each",
      "en",
      "green apples and green beans",
      [{ food: "green apples" }, { food: "green beans" }],
      ["green apples - - -", "green beans - - -"],
    ],
    ["a name across a comma", "en", "Milk, bread", [{ food: "milk bread" }], null],
    [
      "a day after a comma",
      "en",
      "Milk, best before Friday",
      [{ food: "milk", when: "Friday" }],
      ["milk - - 2026-12-18"],
    ],
    // Amount and unit come from the words said around the name.
    ["an amount the model gives", "en", "milk", [{ food: "milk", amount: 2 }], ["milk - - -"]],
    ["an amount after the name", "en", "milk 2 litres", [{ food: "milk" }], ["milk 2 liter -"]],
    ["an amount after a comma", "en", "milk, 2 litres", [{ food: "milk", amount: 2 }], null],
    [
      "a unit not taken over a comma",
      "en",
      "milk two, litres of water",
      [{ food: "milk", amount: 2, unit: "litres" }, { food: "water" }],
      ["milk 2 - -", "water - - -"],
    ],
    [
      "two numbers before a food",
      "en",
      "two 500g bags of flour",
      [{ food: "flour", amount: 2, unit: "bags" }],
      null,
    ],
    [
      "the unit said, not the model's",
      "fr",
      "deux litres de lait jusqu'à vendredi",
      [{ food: "lait", amount: 2, when: "vendredi" }],
      ["lait 2 liter 2026-12-18"],
    ],
    [
      "an and inside a name",
      "nl",
      "macaroni met kaas en twee uien",
      [{ food: "macaroni met kaas" }, { food: "uien", amount: 2 }],
      ["macaroni met kaas - - -", "uien 2 - -"],
    ],
    // A day's words outside `when`, and a year.
    [
      "a day number left out of the day",
      "de",
      "Milch bis Freitag den 25",
      [{ food: "Milch", amount: 25, when: "Freitag" }],
      null,
    ],
    [
      "an ordinal left out of the day",
      "en",
      "yoghurt until the 24th of December",
      [{ food: "yoghurt", when: "December", date: "2026-12-24" }],
      null,
    ],
    [
      "an ordinal and month in the day",
      "en",
      "yoghurt until the 24th of December",
      [{ food: "yoghurt", when: "the 24th of December", date: "2026-12-24" }],
      ["yoghurt - - 2026-12-24"],
    ],
    [
      "a year the date disagrees with",
      "nl",
      "melk tot 24 december 2027",
      [{ food: "melk", when: "24 december 2027", date: "2026-12-24" }],
      null,
    ],
    [
      "a year the date agrees with",
      "nl",
      "melk tot 24 december 2027",
      [{ food: "melk", when: "24 december 2027", date: "2027-12-24" }],
      ["melk - - 2027-12-24"],
    ],
    [
      "a year left out of the day",
      "nl",
      "melk tot 24 december 2027",
      [{ food: "melk", when: "24 december", date: "2027-12-24" }],
      null,
    ],
    [
      "a day with its point before the month",
      "de",
      "Milch bis 18. Dezember",
      [{ food: "Milch", when: "18. Dezember", date: "2026-12-18" }],
      ["Milch - - 2026-12-18"],
    ],
    // A date without its words: the words after the name.
    [
      "a date given without its words",
      "en",
      "milk best before Friday",
      [{ food: "milk", date: "2026-12-18" }],
      ["milk - - 2026-12-18"],
    ],
    [
      "a date given without its words that disagree",
      "en",
      "milk use by the 20th",
      [{ food: "milk", date: "2026-12-21" }],
      null,
    ],
    [
      "a relative day given as a date alone, the date from the words",
      "en",
      "butter best before tomorrow",
      [{ food: "butter", date: "2026-12-18" }],
      ["butter - - 2026-12-17"],
    ],
    [
      "a date alone after an amount",
      "nl",
      "anderhalve liter melk tot morgen",
      [{ food: "melk", date: "2026-12-18" }],
      ["melk 1.5 liter 2026-12-17"],
    ],
    [
      "a date alone in German",
      "de",
      "Milch bis übermorgen",
      [{ food: "Milch", date: "2026-12-18" }],
      ["Milch - - 2026-12-18"],
    ],
    // A day said but left out of the answer: a weekday or tomorrow is dated, the rest needs a date.
    [
      "a weekday no food took",
      "en",
      spec,
      [{ food: "milk" }, { food: "bread" }, { food: "eggs" }],
      ["milk 2 liter 2026-12-18", "bread 1 - -", "eggs 6 - -"],
    ],
    [
      "a weekday no food took in Dutch",
      "nl",
      "twee liter melk tot vrijdag, een brood en zes eieren",
      [{ food: "melk" }, { food: "brood" }, { food: "eieren" }],
      ["melk 2 liter 2026-12-18", "brood 1 - -", "eieren 6 - -"],
    ],
    [
      "a weekday after an amount no food took",
      "en",
      "milk 2 litres until Friday",
      [{ food: "milk" }],
      ["milk 2 liter 2026-12-18"],
    ],
    ["a day number no food took", "en", "milk until the 24th", [{ food: "milk" }], null],
    [
      "next week no food took",
      "nl",
      "drie peren en een zak aardappelen tot volgende week maandag",
      [{ food: "peren" }, { food: "aardappelen" }],
      null,
    ],
    // A name crosses an "and", but not into a food with its own amount.
    [
      "two foods answered as one",
      "nl",
      "macaroni met kaas en twee uien",
      [{ food: "macaroni met kaas en twee uien" }],
      null,
    ],
  ])("reads what was said: %s (%s)", (_, locale, said, foods, rows) => {
    expect(check(foods, said, locale)).toEqual(rows);
  });

  it("takes next Friday on a Friday as a week on, not today", () => {
    const foods = (date: string) => [{ food: "milk", when: "next Friday", date }];

    expect(check(foods("2026-12-18"), "milk until next Friday", "en", on18("en"))).toBeNull();
    expect(check(foods("2026-12-25"), "milk until next Friday", "en", on18("en"))).toEqual([
      "milk - - 2026-12-25",
    ]);
  });

  it("refuses a food with no name, or one longer than a typed add takes", () => {
    expect(check([{ food: "  " }], "milk")).toBeNull();
    expect(check([{ food: "x".repeat(101) }], "x".repeat(101))).toBeNull();
    expect(check([{ food: "milk" }], "10000000 milk")).toBeNull();
  });
});
