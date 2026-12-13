import { afterEach, describe, expect, it, vi } from "vitest";

import { dateKey } from "../../src/lib/helpers";
import { hasDatedStock, planPantryNotifications } from "../../src/lib/pantry-notifications";

const milk = { name: "milk", localeNames: { nl: "melk" }, expiryDate: "2026-12-14", runOut: false };
const morning = new Date(2026, 11, 13, 9).getTime();

describe("Pantry notifications", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("names each food once in the reader's language, even across units", () => {
    const bread = { ...milk, name: "bread", localeNames: { nl: "brood" } };

    expect(planPantryNotifications([milk, bread, milk], morning - 1, "nl")).toEqual([
      { at: morning, names: ["brood", "melk"] },
    ]);
  });

  it("plans nothing for an entry cached by 0.28, which has no date field", () => {
    const entries = JSON.parse('[{ "name": "milk", "localeNames": {} }]');

    expect(hasDatedStock(entries, "2026-12-13")).toBe(false);
    expect(planPantryNotifications(entries, morning - 1, "nl")).toEqual([]);
  });

  it("still asks for dated stock after nine but never schedules a late one", () => {
    expect(hasDatedStock([milk], "2026-12-14")).toBe(true);
    expect(planPantryNotifications([milk], morning + 1, "en")).toEqual([]);
  });

  it("plans nothing for a morning that is exactly nine now", () => {
    expect(planPantryNotifications([milk], morning, "en")).toEqual([]);
  });

  it("ignores expired, undated and run-out entries", () => {
    const entries = [
      { ...milk, expiryDate: "2026-12-12" },
      { ...milk, expiryDate: null },
      { ...milk, runOut: true },
    ];

    expect(hasDatedStock(entries, "2026-12-13")).toBe(false);
    expect(planPantryNotifications(entries, morning - 1, "en")).toEqual([]);
  });

  it("takes the nearest 30 distinct mornings even across gaps", () => {
    const entries = Array.from({ length: 32 }, (_, i) => ({
      ...milk,
      expiryDate: dateKey(new Date(2027, 0, 2 + i * 2)),
    })).reverse();
    const planned = planPantryNotifications([...entries, milk, milk], morning - 1, "en");

    expect(planned).toHaveLength(30);
    expect(planned[0]?.at).toBe(morning);
    expect(planned.at(-1)?.at).toBe(new Date(2027, 0, 57, 9).getTime());
  });

  it.each([
    ["Europe/Amsterdam", 2, 29, 23],
    ["Europe/Amsterdam", 9, 25, 25],
    ["America/New_York", 2, 8, 23],
    ["America/New_York", 10, 1, 25],
  ])("keeps local nine across %s's clock change in month %i", (zone, month, day, hours) => {
    vi.stubEnv("TZ", zone);
    const expiry = new Date(2026, month, day, 9);
    const at = new Date(2026, month, day - 1, 9).getTime();

    expect(expiry.getTime() - at).toBe(hours * 3600000);
    expect(
      planPantryNotifications([{ ...milk, expiryDate: dateKey(expiry) }], at - 1, "en")
    ).toEqual([{ at, names: ["milk"] }]);
  });
});
