/**
 * Converting a recipe's measurements between metric and US without a
 * language model (#599). A weight becomes a weight and a volume a volume, by
 * the unit table's own sizes, except where the food decides otherwise:
 *
 * - to metric, a cup of a food that is not poured is weighed through its
 *   density, so "2 cups flour" is 250 g while "1 cup milk" stays 240 ml;
 * - to US, a weight of a poured food, or a spoonful's weight of anything, is
 *   measured through its density, so "200 g milk" is ¾ cup and "5 g salt"
 *   ¾ tsp, while "500 g beef" stays a weight: 1 lb.
 *
 * Spoons belong to both systems and stay as written. Every result is rounded
 * to what a kitchen measures: 5 g, ¼ cup, ½ tbsp. Step text gets its oven
 * temperatures and its plain measures converted the same way, with no food
 * to go on.
 */
import type { MeasurementSystem } from "@norish/shared/contracts";

import type { UnitId } from "./units";
import { formatAmountAsDecimal, formatAmountAsFraction } from "./format-amount";
import { rangeTop } from "./ingredient-line";
import { METRIC_UNITS, resolveUnit, unitById } from "./units";

/** What a line's food tells a conversion: grams per millilitre, and whether it is poured. */
export interface FoodMeasure {
  density: number | null;
  poured: boolean;
}

/** An amount in a unit as a recipe line stores it: a units-map id, or "kg". */
export interface Measure {
  amount: number;
  unit: string;
}

const SPOONS: ReadonlySet<UnitId> = new Set(["teaspoon", "tablespoon"]);

/** The volume below which a weight converted to US is spooned rather than weighed: ¼ cup. */
const SPOONFUL_ML = 60;

const OUNCE = unitById("ounce").magnitude;

function roundTo(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(3));
}

/** An amount rounded to what a kitchen measures in `unit`. */
function roundIn(amount: number, unit: string): number {
  switch (unit) {
    case "kg":
    case "liter":
      return roundTo(amount, 0.01);
    case "gram":
    case "milliliter":
      return amount < 10
        ? roundTo(amount, 0.1)
        : amount < 100
          ? Math.round(amount)
          : roundTo(amount, 5);
    case "teaspoon":
      return Math.max(roundTo(amount, 0.25), 0.125);
    case "tablespoon":
      return roundTo(amount, 0.5);
    case "cup": {
      if (amount >= 4) return roundTo(amount, 0.5);
      const quarters = roundTo(amount, 0.25);
      const thirds = roundTo(amount, 1 / 3);

      return Math.abs(thirds - amount) < Math.abs(quarters - amount) ? thirds : quarters;
    }
    case "ounce":
      return amount < 1 ? roundTo(amount, 0.25) : roundTo(amount, 0.5);
    case "pound":
      return roundTo(amount, 0.25);
    default:
      return amount;
  }
}

/**
 * An amount a conversion elsewhere wrote, a language model's say, rounded to
 * what a kitchen measures in its unit the way this module's own results are.
 * An amount in a unit this module does not round comes back as it was.
 */
export function roundMeasure(amount: number, unitWord: string): number {
  const id = resolveUnit(unitWord)?.id ?? unitWord;
  // This module's own results spell a kilogram "kg".
  const unit = id === "kilogram" ? "kg" : id;

  return amount > 0 ? roundIn(amount, unit) : amount;
}

function metric(base: number, unit: "gram" | "milliliter"): Measure {
  return base >= 1000
    ? { amount: base / 1000, unit: unit === "gram" ? "kg" : "liter" }
    : { amount: base, unit };
}

function usVolume(ml: number): Measure {
  if (ml < 15) return { amount: ml / 5, unit: "teaspoon" };
  if (ml < SPOONFUL_ML) return { amount: ml / 15, unit: "tablespoon" };

  return { amount: ml / 240, unit: "cup" };
}

/** A weight in ounces or pounds; null under half an ounce, which no ounce says honestly. */
function usMass(grams: number): Measure | null {
  const ounces = grams / OUNCE;

  if (ounces < 0.5) return null;

  return ounces >= 16 ? { amount: ounces / 16, unit: "pound" } : { amount: ounces, unit: "ounce" };
}

/** The converted amount before rounding, in the unit it reads best in. */
function convertUnrounded(
  amount: number,
  unitWord: string,
  target: MeasurementSystem,
  food?: FoodMeasure | null
): Measure | null {
  const unit = resolveUnit(unitWord);

  if (!(amount > 0) || !unit || SPOONS.has(unit.id)) return null;

  const isMetric = METRIC_UNITS.has(unit.id);

  if (target === "metric" ? isMetric : !isMetric) return null;

  const base = amount * unit.magnitude;
  const density = food?.density ?? null;

  if (unit.family === "volume") {
    if (target === "us") return usVolume(base);

    return density && !food?.poured ? metric(base * density, "gram") : metric(base, "milliliter");
  }

  if (unit.family !== "mass") return null;
  if (target === "metric") return metric(base, "gram");

  const ml = density ? base / density : null;

  return ml !== null && (food?.poured || ml < SPOONFUL_ML) ? usVolume(ml) : usMass(base);
}

/**
 * An amount in a unit, converted to the target system; null where it stays
 * as written: a spoon, a unit already in the target system, anything that is
 * not a weight or a volume, or a few grams of a food with no density to
 * spoon it by.
 */
export function convertMeasure(
  amount: number,
  unitWord: string,
  target: MeasurementSystem,
  food?: FoodMeasure | null
): Measure | null {
  const converted = convertUnrounded(amount, unitWord, target, food);

  return converted && { amount: roundIn(converted.amount, converted.unit), unit: converted.unit };
}

/** A range in one unit: the upper end's, or the lower end's where rounding in the upper's zeroes
 * the lower end or meets the upper; null upper amount where the ends meet, before or after. */
export function convertRange(
  amount: number,
  amountMax: number,
  unitWord: string,
  target: MeasurementSystem,
  food?: FoodMeasure | null
): (Measure & { amountMax: number | null }) | null {
  if (!(amountMax > amount)) {
    const one = convertMeasure(amount, unitWord, target, food);

    return one && { ...one, amountMax: null };
  }
  const low = convertUnrounded(amount, unitWord, target, food);
  const high = convertUnrounded(amountMax, unitWord, target, food);

  if (!low || !high) return null;
  const inUnit = (unit: string, upper: number) => ({
    amount: roundIn((upper * amount) / amountMax, unit),
    amountMax: roundIn(upper, unit),
    unit,
  });
  const upperUnit = inUnit(high.unit, high.amount);
  const { unit, ...ends } =
    upperUnit.amount > 0 && upperUnit.amount < upperUnit.amountMax
      ? upperUnit
      : inUnit(low.unit, (low.amount * amountMax) / amount);

  return { amount: ends.amount, amountMax: rangeTop(ends.amount, ends.amountMax), unit };
}

const LABELS: Record<string, [one: string, many: string]> = {
  gram: ["g", "g"],
  kg: ["kg", "kg"],
  milliliter: ["ml", "ml"],
  liter: ["l", "l"],
  ounce: ["oz", "oz"],
  pound: ["lb", "lb"],
  cup: ["cup", "cups"],
  tablespoon: ["tbsp", "tbsp"],
  teaspoon: ["tsp", "tsp"],
};

const VULGAR: Record<string, number> = {
  "½": 0.5,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 0.25,
  "¾": 0.75,
  "⅛": 0.125,
};

/** "2", "1.5", "1,5", "1/2", "1 1/2", "½" and "1½". */
const NUMBER = String.raw`\d+\s\d+\/\d+|\d+\/\d+|\d*[½⅓⅔¼¾⅛]|\d+(?:[.,]\d+)?`;

/**
 * A number and the word or two after it, never part of a range ("2-3 cups")
 * or of a longer number. Whether the words are a unit is the unit table's
 * call, so "2 cm" and "5 minutes" stay as written.
 */
const MEASURE = new RegExp(
  String.raw`(?<![\d.,/\-–])(${NUMBER})\s?(\p{L}+)(?:(\.?\s?)(\p{L}+))?`,
  "gu"
);

/** "350°F", "350 °F", "350 degrees F", "350 degrees", "350°" and "350F". */
const TEMPERATURE =
  /(?<!\d)(\d{2,3})\s?(?:(?:°|º|degrees?)(?:\s?(Fahrenheit|Celsius|F|C)\b)?|(F|C)\b)/g;

function parseNumber(text: string): number {
  return text.split(/\s+/).reduce((sum, part) => {
    const vulgar = VULGAR[part.slice(-1)];

    if (vulgar !== undefined) return sum + Number(part.slice(0, -1) || 0) + vulgar;

    const [numerator, denominator] = part.split("/");

    return sum + Number(numerator!.replace(",", ".")) / Number(denominator ?? 1);
  }, 0);
}

function written({ amount, unit }: Measure, target: MeasurementSystem): string {
  const number =
    target === "us" ? formatAmountAsFraction(amount, unit) : formatAmountAsDecimal(amount, unit);
  const [one, many] = LABELS[unit] ?? [unit, unit];

  return `${number} ${amount > 1 ? many : one}`;
}

/**
 * A temperature with no scale is in the scale the recipe is converted from:
 * "350 degrees" in a US recipe is Fahrenheit, "200°" in a metric one Celsius.
 * Oven temperatures land on the steps an oven dial has.
 */
function convertTemperatures(text: string, target: MeasurementSystem): string {
  const source = target === "metric" ? "F" : "C";

  return text.replace(TEMPERATURE, (match, degrees: string, named?: string, letter?: string) => {
    if ((named ?? letter ?? source)[0] !== source) return match;

    const value = Number(degrees);

    return target === "metric"
      ? `${roundTo(((value - 32) * 5) / 9, 5)}°C`
      : `${roundTo((value * 9) / 5 + 32, value >= 120 ? 25 : 5)}°F`;
  });
}

/** A step's text with its temperatures and plain measures in the target system. */
export function convertStepText(text: string, target: MeasurementSystem): string {
  return convertTemperatures(text, target).replace(
    MEASURE,
    (match, number: string, word: string, gap?: string, next?: string) => {
      const amount = parseNumber(number);
      const twoWords = next ? convertMeasure(amount, `${word}${gap}${next}`, target) : null;

      if (twoWords) return written(twoWords, target);

      const oneWord = convertMeasure(amount, word, target);

      return oneWord ? `${written(oneWord, target)}${next ? `${gap}${next}` : ""}` : match;
    }
  );
}
