import { dateKey } from "@norish/shared/lib/helpers";

/** The cookie the browser keeps its IANA time zone in, so the server knows the reader's date. */
export const TIME_ZONE_COOKIE = "norish-tz";

/** `YYYY-MM-DD` of `now` in `timeZone`, or in this runtime's zone when that is missing or unknown. */
export function dateInTimeZone(now: Date, timeZone: string | undefined): string {
  return formatterFor(timeZone)?.format(now) ?? dateKey(now);
}

/** `timeZone` when this runtime knows it; undefined when it is missing or unknown. */
export function knownTimeZone(timeZone: string | undefined): string | undefined {
  return formatterFor(timeZone) ? timeZone : undefined;
}

/** The reader's IANA time zone from a Cookie header, or undefined when missing or unknown. */
export function timeZoneFromCookieHeader(cookieHeader: string | null): string | undefined {
  if (!cookieHeader) return undefined;

  for (const part of cookieHeader.split(";")) {
    const sep = part.indexOf("=");

    if (sep === -1) continue;
    if (part.slice(0, sep).trim() !== TIME_ZONE_COOKIE) continue;

    try {
      return knownTimeZone(decodeURIComponent(part.slice(sep + 1).trim()));
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function formatterFor(timeZone: string | undefined): Intl.DateTimeFormat | null {
  if (!timeZone) return null;

  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    // A zone this runtime doesn't know: a RangeError.
    return null;
  }
}

/** Older clients omit the day, so use the reader's time zone when available. */
export function readerToday(timeZone: string | undefined, today?: string): string {
  return today ?? dateInTimeZone(new Date(), timeZone);
}
