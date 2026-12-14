import { describe, expect, it } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { createPantryStockText } from "@norish/shared/lib/pantry-stock-text";

const { expiry, line, card } = createPantryStockText({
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

  it("says of a card its first entry, how many more, and what a run-out food had", () => {
    const eggs = entry({ amount: 6, expiryDate: "2026-12-18" });

    expect(card({ key: "i", entries: [eggs, entry(), entry()] })).toEqual({
      stock: "6 · more 2",
      expiry: { text: "expiresOn Dec 18", tone: "soon" },
    });
    expect(card({ key: "i", entries: [entry({ amount: 500, unit: "ml", runOut: true })] })).toEqual(
      { stock: "had 500 ml", expiry: null }
    );
    expect(card({ key: "i", entries: [entry()] })).toEqual({ stock: "", expiry: null });
  });
});
