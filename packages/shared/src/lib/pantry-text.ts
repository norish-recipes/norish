import type { UnitsMap } from "@norish/config/zod/server-config";
import { parseGroceryLine } from "@norish/shared/lib/ingredient-line";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

import type { PantryStock } from "./pantry";

/** What the Pantry's field says: a food, and what its text says of the entry. */
export type PantryReading = PantryStock & { name: string };

const DATE_AT_END = /(?<=^|\s)(\d+)([-/.])(\d+)\2(\d+)$/;
// Three numbers written as a date is, anywhere in a word; the parser would take them apart.
const DATE_LIKE = /\d{1,4}(?:([-/.])\d{1,2}\1\d{1,4}|[-/.]\d{1,2}[-/.]\d{4})/;
// "18-12" at the end: a day and month, where a rising pair is a range and "1/2" a fraction.
const DAY_AND_MONTH = /^(\d+)[-/](\d+)$/;
const HELD = "norishheldword";

/** A full date at the very end of the text, in the order `locale` writes one, as `YYYY-MM-DD`. */
function takeDateOffEnd(text: string, locale: string) {
  const match = DATE_AT_END.exec(text);

  if (match) {
    const order = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(0)
      .map((part) => part.type)
      .filter((type) => type === "year" || type === "month" || type === "day");
    const written = [match[1]!, match[3]!, match[4]!];
    const part = (type: "year" | "month" | "day") => written[order.indexOf(type)]!;
    const [year, month, day] = [part("year"), part("month"), part("day")];
    const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;

    if (year.length === 4 && DateStringSchema.safeParse(date).success) {
      return { rest: text.slice(0, match.index).trimEnd(), expiryDate: date };
    }
  }

  return { rest: text, expiryDate: null };
}

/** An ordinary line's parse, with what only looks like a date left in the name as written. */
function readLine(text: string, units: UnitsMap) {
  const held: string[] = [];
  const words = text.split(/\s+/);
  const shielded = words.map((word, at) => {
    const pair = at > 0 && at === words.length - 1 ? DAY_AND_MONTH.exec(word) : null;

    if (!DATE_LIKE.test(word) && !(pair && Number(pair[1]) > Number(pair[2]))) return word;
    held.push(word);

    return HELD;
  });
  const line = parseGroceryLine(shielded.join(" "), units);
  const name = line?.name.replaceAll(HELD, () => held.shift()!) ?? "";
  // The parser cuts "7-up" into an amount and keeps the word too: then it was never an amount.
  const cut =
    line?.amount != null && /^\d\S*\p{L}/u.test(words[0]!) && name.split(" ").includes(words[0]!);

  if (!line || cut) return { name: text, amount: null, unit: null };

  return {
    name,
    // As the amount column holds it.
    amount: line.amount === null ? null : Math.round(line.amount * 1000) / 1000,
    unit: line.unit,
  };
}

/** The date is taken off first, so the rest reads as if it had never been typed. */
export function readPantryText(text: string, locale: string, units: UnitsMap): PantryReading {
  const { rest, expiryDate } = takeDateOffEnd(text.trim(), locale);

  return { ...readLine(rest, units), expiryDate };
}
