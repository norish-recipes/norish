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
  const phrase = "two litres of milk best before Friday, a loaf of bread and six eggs";
  // Wednesday 16 December 2026.
  const { days } = spokenCalendar(new Date(2026, 11, 16, 12), "en");
  const check = (foods: SpokenFood[], said = phrase, calendar = days) =>
    checkSpokenFoods(foods, said, calendar, units);

  it("takes the answer as rows, units as a typed unit is stored", () => {
    expect(
      check([
        { food: "milk", amount: 2, unit: "litres", when: "Friday", date: "2026-12-18" },
        { food: "bread", amount: 1, unit: "loaf" },
        { food: "egg", amount: 6, unit: null, date: null },
      ])
    ).toEqual([
      { name: "milk", amount: 2, unit: "liter", expiryDate: "2026-12-18" },
      { name: "bread", amount: 1, unit: "loaf", expiryDate: null },
      { name: "egg", amount: 6, unit: null, expiryDate: null },
    ]);
  });

  it("looks a weekday up in the calendar, whatever date the model gave", () => {
    expect(check([{ food: "milk", when: "Friday", date: "2026-12-17" }])?.[0]?.expiryDate).toBe(
      "2026-12-18"
    );
    expect(check([{ food: "milk", when: "friday" }])?.[0]?.expiryDate).toBe("2026-12-18");
    const dutch = spokenCalendar(new Date(2026, 11, 16, 12), "nl").days;

    expect(
      check([{ food: "melk", when: "vrijdag", date: "2026-12-17" }], "melk tot vrijdag", dutch)?.[0]
        ?.expiryDate
    ).toBe("2026-12-18");
  });

  it("keeps the model's date for other words said", () => {
    expect(
      check([{ food: "milk", when: "the 20th", date: "2026-12-20" }], "milk use by the 20th")?.[0]
        ?.expiryDate
    ).toBe("2026-12-20");
  });

  it("refuses an answer without foods", () => {
    expect(check([])).toBeNull();
  });

  it("refuses a food whose words the phrase doesn't hold, or no name at all", () => {
    expect(check([{ food: "milk" }, { food: "butter" }])).toBeNull();
    expect(check([{ food: "oat milk" }])).toBeNull();
    expect(check([{ food: "  " }])).toBeNull();
    expect(check([{ food: "x".repeat(101) }], "x".repeat(101))).toBeNull();
  });

  it("refuses an amount no entry can hold", () => {
    expect(check([{ food: "milk", amount: 0 }])).toBeNull();
    expect(check([{ food: "milk", amount: -1 }])).toBeNull();
    expect(check([{ food: "milk", amount: 10_000_000 }])).toBeNull();
    expect(check([{ food: "milk", amount: 1.23456 }])).toEqual([
      { name: "milk", amount: 1.235, unit: null, expiryDate: null },
    ]);
  });

  it("refuses a date not said, a day the phrase doesn't hold, before today, or no real date", () => {
    expect(check([{ food: "milk", date: "2026-12-18" }])).toBeNull();
    expect(check([{ food: "milk", when: "Monday", date: "2026-12-21" }])).toBeNull();
    expect(check([{ food: "milk", when: "best before", date: "2026-12-15" }])).toBeNull();
    expect(check([{ food: "milk", when: "best before", date: "2026-02-30" }])).toBeNull();
    expect(check([{ food: "milk", when: "best before" }])).toBeNull();
    expect(
      check([{ food: "milk", when: "best before", date: "2026-12-16" }])?.[0]?.expiryDate
    ).toBe("2026-12-16");
  });

  it("reads the phrase's words in its own language", () => {
    expect(
      check([{ food: "ei", amount: 6 }], "zes eieren en twee liter melk")?.map((row) => row.name)
    ).toEqual(["ei"]);
  });
});
