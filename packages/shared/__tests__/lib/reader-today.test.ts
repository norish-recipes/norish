import { describe, expect, it } from "vitest";

import { dateKey } from "@norish/shared/lib/helpers";
import {
  dateInTimeZone,
  knownTimeZone,
  TIME_ZONE_COOKIE,
  timeZoneFromCookieHeader,
} from "@norish/shared/lib/reader-today";

const LATE_EVENING_UTC = new Date("2026-10-16T22:30:00Z");

describe("reader-today", () => {
  it("formats a moment as YYYY-MM-DD in the reader's time zone", () => {
    expect(dateInTimeZone(LATE_EVENING_UTC, "Europe/Amsterdam")).toBe("2026-10-17");
    expect(dateInTimeZone(LATE_EVENING_UTC, "America/Los_Angeles")).toBe("2026-10-16");
    expect(dateInTimeZone(LATE_EVENING_UTC, "UTC")).toBe("2026-10-16");
    expect(dateInTimeZone(LATE_EVENING_UTC, undefined)).toBe(dateKey(LATE_EVENING_UTC));
    expect(dateInTimeZone(LATE_EVENING_UTC, "Not/AZone")).toBe(dateKey(LATE_EVENING_UTC));
  });

  it("extracts and validates the reader's time zone from a Cookie header", () => {
    expect(knownTimeZone("Europe/Amsterdam")).toBe("Europe/Amsterdam");
    expect(knownTimeZone("Not/AZone")).toBeUndefined();
    expect(timeZoneFromCookieHeader(`session=abc; ${TIME_ZONE_COOKIE}=Europe/Amsterdam`)).toBe(
      "Europe/Amsterdam"
    );
    expect(timeZoneFromCookieHeader(`${TIME_ZONE_COOKIE}=America%2FLos_Angeles`)).toBe(
      "America/Los_Angeles"
    );
    expect(timeZoneFromCookieHeader(`${TIME_ZONE_COOKIE}=Not/AZone`)).toBeUndefined();
    expect(timeZoneFromCookieHeader("session=abc")).toBeUndefined();
    expect(timeZoneFromCookieHeader(null)).toBeUndefined();
  });
});
