import Fraction from "fraction.js";

import type { AMOUNT_DISPLAY_MODES } from "../contracts/zod/device-preferences";
import { METRIC_UNITS, resolveUnit } from "./units";

export type AmountDisplayMode = (typeof AMOUNT_DISPLAY_MODES)[number];

/**
 * Unicode fraction symbols for common cooking fractions.
 * These render nicer than "1/2" style fractions.
 */
const UNICODE_FRACTIONS: Record<string, string> = {
  "1/2": "½",
  "1/3": "⅓",
  "2/3": "⅔",
  "1/4": "¼",
  "3/4": "¾",
  "1/5": "⅕",
  "2/5": "⅖",
  "3/5": "⅗",
  "4/5": "⅘",
  "1/6": "⅙",
  "5/6": "⅚",
  "1/8": "⅛",
  "3/8": "⅜",
  "5/8": "⅝",
  "7/8": "⅞",
};

/**
 * Format a fraction string (e.g., "1/2") using Unicode symbols when available.
 */
function toUnicodeFraction(fractionStr: string): string {
  return UNICODE_FRACTIONS[fractionStr] ?? fractionStr;
}

/** The small metric units read as whole numbers from 10 up and one decimal below. */
const SMALL_METRIC = new Set(["gram", "milligram", "milliliter", "centiliter", "deciliter"]);

function metricId(unit: string | null | undefined) {
  const id = resolveUnit(unit)?.id;

  return id && METRIC_UNITS.has(id) ? id : null;
}

/** Two decimals below 0.1, and never 0 for an amount that is not. */
function smallDecimal(num: number): string {
  const fixed = Number(num.toFixed(2));

  return String(fixed !== 0 ? fixed : Number(num.toPrecision(1)));
}

/** A decimal without trailing zeros; g and ml are whole from 10 up, else one decimal, and
 * below 0.1 any unit shows two decimals, never 0 for a non-zero amount. */
export function formatAmountAsDecimal(n: number | null | string, unit?: string | null): string {
  if (n == null || n === "") return "";

  const num = typeof n === "string" ? parseFloat(n) : n;

  if (isNaN(num)) return String(n);
  if (Number.isInteger(num)) return String(num);
  if (Math.abs(num) < 0.1) return smallDecimal(num);

  const id = metricId(unit);

  if (id && SMALL_METRIC.has(id)) {
    return Math.abs(num) >= 10 ? String(Math.round(num)) : num.toFixed(1).replace(/\.0$/, "");
  }

  // Remove trailing zeros (e.g., 2.50 -> 2.5); a zero only starts the run when
  // no zero or point stands before it, so the match never restarts inside one.
  return num.toFixed(2).replace(/\.0+$|(?<![.0])0+$/, "");
}

/**
 * Format a number as a fraction string using Unicode symbols.
 * Examples:
 *   0.5 -> "½"
 *   1.5 -> "1 ½"
 *   0.333 -> "⅓"
 *   2.75 -> "2 ¾"
 *
 * Falls back to decimal for numbers that don't convert to nice fractions.
 */
export function formatAmountAsFraction(n: number | null | string, unit?: string | null): string {
  if (n == null || n === "") return "";

  const num = typeof n === "string" ? parseFloat(n) : n;

  if (isNaN(num)) return String(n);
  if (Number.isInteger(num)) return String(num);
  if (metricId(unit)) return formatAmountAsDecimal(num, unit);

  try {
    // Use fraction.js with simplification to handle floating point imprecision
    // Tolerance of 0.01 allows 0.333 to become 1/3, 0.666 to become 2/3, etc.
    const frac = new Fraction(num).simplify(0.01);

    const wholePart = Math.floor(Math.abs(num));
    const isNegative = num < 0;

    // Get the fractional part
    const fracPart = frac.mod(1).abs();

    if (fracPart.valueOf() === 0) {
      // A whole number after simplification, unless that whole is a non-zero amount's 0.
      return Math.round(num) === 0 ? formatAmountAsDecimal(num) : String(Math.round(num));
    }

    const fractionStr = fracPart.toFraction();
    const unicodeFrac = toUnicodeFraction(fractionStr);

    // Only common kitchen fractions and sixteenths read as fractions; anything else is decimal.
    if (!(fractionStr in UNICODE_FRACTIONS) && !fractionStr.endsWith("/16")) {
      return formatAmountAsDecimal(num);
    }

    const sign = isNegative ? "-" : "";

    if (wholePart === 0) {
      return `${sign}${unicodeFrac}`;
    }

    return `${sign}${wholePart} ${unicodeFrac}`;
  } catch {
    // If fraction.js fails, fall back to decimal
    return formatAmountAsDecimal(num);
  }
}

/**
 * Format an amount based on the display mode preference.
 */
export function formatAmount(
  n: number | null | string,
  mode: AmountDisplayMode = "decimal",
  unit?: string | null
): string {
  return mode === "fraction" ? formatAmountAsFraction(n, unit) : formatAmountAsDecimal(n, unit);
}

/** A line's amount as shown, both ends in one form: fractions where both have one, else `decimal`.
 * A range reads "1–2", "2 ½ – 5" beside a mixed number, one amount where the ends read the same. */
export function formatLineAmount(
  amount: number | null | string,
  amountMax: number | null | undefined,
  mode: AmountDisplayMode = "decimal",
  unit?: string | null,
  decimal: (n: number | string, unit?: string | null) => string = formatAmountAsDecimal
): string {
  if (amount == null || amount === "") return "";
  const ends = amountMax == null ? [amount] : [amount, amountMax];
  // A metric unit has no fraction form; elsewhere the formatter's fallback is a decimal with a point.
  const fractions =
    mode === "fraction" && !metricId(unit) ? ends.map((n) => formatAmountAsFraction(n, unit)) : [];
  const [lower = "", upper] =
    fractions.length && fractions.every((text) => !text.includes("."))
      ? fractions
      : ends.map((n) => decimal(n, unit));

  if (upper === undefined || upper === lower) return lower;

  return /\s/.test(lower + upper) ? `${lower} – ${upper}` : `${lower}–${upper}`;
}

/** The amount a line's unit is pluralised by: a range's upper end, else its amount. */
export function pluralAmount<T>(line: { amount: T; amountMax?: number | null }): number | T {
  return line.amountMax ?? line.amount;
}
