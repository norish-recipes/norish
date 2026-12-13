import type { UnitsMap } from "@norish/config/zod/server-config";
import { parseGroceryLine } from "@norish/shared/lib/ingredient-line";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

import type { PantryStock } from "./pantry";
import { roundPantryAmount } from "./pantry";

/** What the Pantry's field says: a food, and what its text says of the entry. */
type PantryReading = PantryStock & { name: string };

type DatePart = "year" | "month" | "day";

/** Three numbers joined by one separator, at the end of a text. */
const THREE_NUMBERS = String.raw`(\d+)([-/.])(\d+)\2(\d+)$`;
const DATE_AT_END = new RegExp(String.raw`(?<=^|\s)${THREE_NUMBERS}`);
// A word ending in three numbers joined by one separator, a date or not, alone or after a letter.
// Mixed separators ("10-1/2", "1-2.25") stay amounts.
const DATE_LIKE = new RegExp(String.raw`(?<=^|\p{L})${THREE_NUMBERS}`, "u");
const PAIR = /^(\d+)[-/.](\d+)$/;

const orders = new Map<string, DatePart[]>();

/** The order `locale` writes a date's parts in. */
function dateOrder(locale: string): DatePart[] {
  let order = orders.get(locale);

  if (!order) {
    order = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(0)
      .map((part) => part.type)
      .filter((type) => type === "year" || type === "month" || type === "day");
    orders.set(locale, order);
  }

  return order;
}

/** The written numbers as `YYYY-MM-DD`, or null where that is no date. */
function isoDate(year: string, month: string, day: string): string | null {
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;

  return year.length === 4 && DateStringSchema.safeParse(date).success ? date : null;
}

/** A full date at the very end of the text, in the order `locale` writes one. */
function takeDateOffEnd(text: string, locale: string) {
  const match = DATE_AT_END.exec(text);

  if (match) {
    const order = dateOrder(locale);
    const written = [match[1]!, match[3]!, match[4]!];
    const part = (type: DatePart) => written[order.indexOf(type)]!;
    const expiryDate = isoDate(part("year"), part("month"), part("day"));

    if (expiryDate) return { rest: text.slice(0, match.index).trimEnd(), expiryDate };
  }

  return { rest: text, expiryDate: null };
}

/** "18-12" in Dutch, "12/18" in US English: a real day and month without a year. */
function isDayAndMonth(word: string, locale: string): boolean {
  const match = PAIR.exec(word);

  if (!match) return false;
  const [first, second] = dateOrder(locale).filter((type) => type !== "year");
  const written = { [first!]: match[1]!, [second!]: match[2]! };

  // A leap year, so 29 February counts.
  return isoDate("2000", written.month!, written.day!) !== null;
}

/** An ordinary line's parse of all but the words that look like a date, which end its name. */
function readLine(text: string, locale: string, units: UnitsMap) {
  const words = text.split(/\s+/);
  const kept: string[] = [];
  const taken: string[] = [];

  words.forEach((word, at) => {
    const last = at > 0 && at === words.length - 1;

    (DATE_LIKE.test(word) || (last && isDayAndMonth(word, locale)) ? taken : kept).push(word);
  });

  // With nothing taken out the text goes as typed, its spacing too.
  const line = parseGroceryLine(taken.length ? kept.join(" ") : text, units);

  if (!line) return { name: text, amount: null, unit: null };

  return {
    name: [line.name, ...taken].filter(Boolean).join(" "),
    amount: line.amount === null ? null : roundPantryAmount(line.amount),
    unit: line.unit,
  };
}

/** The date is taken off first, so the rest reads as if it had never been typed. */
export function readPantryText(text: string, locale: string, units: UnitsMap): PantryReading {
  const { rest, expiryDate } = takeDateOffEnd(text.trim(), locale);

  return { ...readLine(rest, locale, units), expiryDate };
}
