import { describe, expect, it } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { createPantryStockText } from "@norish/shared/lib/pantry-stock-text";

const {
  entry: stock,
  expiry,
  expiring,
  line,
  card,
  longDate,
  shortDate,
  spoken,
  toAdd,
} = createPantryStockText({
  locale: "en",
  today: "2026-12-14",
  say: (message, values) => [message, ...Object.values(values ?? {})].join(" "),
  formatAmountUnit: (amount, unit) => [amount, unit].filter(Boolean).join(" "),
});

const entry = (over: Partial<PantryIngredientDto> = {}): PantryIngredientDto => ({
  id: "e",
  userId: "u1",
  ingredientId: "i",
  name: "egg",
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
  ...over,
});

describe("createPantryStockText", () => {
  it.each([
    ["2026-12-13", "expired Dec 13", "expired"],
    ["2026-12-14", "expiresToday", "soon"],
    ["2026-12-15", "expiresTomorrow", "soon"],
    ["2026-12-20", "expiresOn Dec 20", "soon"],
    ["2026-12-21", "expiresOn Dec 21", "none"],
    ["2027-01-03", "expiresOn Jan 3, 2027", "none"],
    [null, "noDate", "none"],
  ])("writes %s on 14 December as %s", (date, text, tone) => {
    expect(expiry(date)).toEqual({ text, tone });
  });

  it("writes the date in its mid-line words only after an amount", () => {
    expect(line(entry({ amount: 6, expiryDate: "2026-12-15" }))).toEqual({
      before: "6 · ",
      expiry: { text: "inLine.expiresTomorrow", tone: "soon" },
    });
    expect(line(entry({ amount: 6 })).expiry.text).toBe("inLine.noDate");
    expect(line(entry({ expiryDate: "2026-12-15" }))).toEqual({
      before: "",
      expiry: { text: "expiresTomorrow", tone: "soon" },
    });
  });

  it("tells two entries of one amount apart by their dates", () => {
    expect(stock(entry({ amount: 1, expiryDate: "2026-12-15" })).name).toBe("1, expiresTomorrow");
    expect(stock(entry({ amount: 1, expiryDate: "2026-12-18" })).name).toBe("1, expiresOn Dec 18");
    expect(stock(entry()).name).toBe("noDate");
    expect(spoken("Used", "", "1 liter")).toBe("Used, 1 liter");
  });

  it("writes a date out, with its year where that is another", () => {
    expect(longDate("2026-12-18")).toBe("Friday, December 18");
    expect(longDate("2027-01-03")).toBe("Sunday, January 3, 2027");
  });

  it("writes a date short, with its year where that is another", () => {
    expect(shortDate("2026-12-22")).toBe("Dec 22");
    expect(shortDate("2027-03-03")).toBe("Mar 3, 2027");
  });

  it("says why a recipe ranks up, in the colour of the date", () => {
    const chicken = { name: "chicken", localeNames: {}, expiryDate: "2026-12-15" };

    expect(expiring(chicken, (parts) => `${parts.expiry}: ${parts.food}`)).toEqual({
      text: "expiresTomorrow: chicken",
      tone: "soon",
    });
  });

  it("says of a card its first entry, how many more, and what a run-out food had", () => {
    const eggs = entry({ amount: 6, expiryDate: "2026-12-18" });

    expect(card({ key: "i", entries: [eggs, entry(), entry()] })).toEqual({
      stock: "6 · more 2",
      expiry: { text: "expiresOn Dec 18", tone: "soon" },
      label: "egg, 6, more 2, expiresOn Dec 18",
    });
    expect(
      card({
        key: "i",
        entries: [entry({ amount: 500, unit: "ml", expiryDate: "2026-12-18", runOut: true })],
      })
    ).toMatchObject({ stock: "had 500 ml", label: "egg, had 500 ml, runOut" });
    expect(card({ key: "i", entries: [entry()] })).toEqual({
      stock: "",
      expiry: null,
      label: "egg",
    });
  });

  it("words a to-add row: its amount, its chip's date or Date, and what opening it says", () => {
    const row = { food: "tahini", amount: 2, unit: "jar", expiryDate: null };

    expect(toAdd(row)).toEqual({
      name: "tahini",
      amount: "2 jar",
      chip: "date",
      label: "editEntry tahini, 2 jar",
    });
    expect(
      toAdd({
        ...row,
        food: { name: "milk", localeNames: { nl: "melk" } },
        amount: null,
        unit: null,
        expiryDate: "2026-12-22",
      })
    ).toEqual({
      name: "milk",
      amount: "",
      chip: "Dec 22",
      label: "editEntry milk, Tuesday, December 22",
    });
  });

  it("words packs counted from scans as their number times one pack's size", () => {
    const row = { food: "milk", amount: 2, unit: "l", expiryDate: null };
    const size = { amount: 1, unit: "l" };

    expect(toAdd({ ...row, scans: 2, size, counted: true }).amount).toBe("2 × 1 l");
    // One pack, or an amount set by hand, reads as the amount.
    expect(toAdd({ ...row, amount: 1, scans: 1, size, counted: true }).amount).toBe("1 l");
    expect(toAdd({ ...row, amount: 3, scans: 2, size, counted: false }).amount).toBe("3 l");
  });
});
