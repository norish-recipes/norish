import type { ExtraNutrients } from "@norish/shared/contracts/nutrients";
import { knownExtras } from "@norish/shared/contracts/nutrients";

/** The leading number of a stated value ("300 kcal", "25g", "12,5 g", "1,200 mg"), or null. */
export function parseNutritionValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  const number = value.trim().match(/^[\d.,]+/)?.[0] ?? "";
  // "1,200" groups thousands; any other comma is a decimal one.
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(number)
    ? number.replaceAll(",", "")
    : number.replace(",", ".");
  const parsed = Number.parseFloat(plain);

  return Number.isFinite(parsed) ? parsed : null;
}

/** A value meant in milligrams, read as milligrams whatever mass unit it is written in:
 * "0.48 g" is 480 mg, a bare number is already milligrams. */
export function parseMilligrams(value: unknown): number | null {
  const parsed = parseNutritionValue(value);

  if (parsed == null || typeof value !== "string") return parsed;

  const unit = value
    .replace(/^[\d.,\s]+/, "")
    .trim()
    .toLowerCase();

  if (unit.startsWith("mg") || unit.startsWith("milligram")) return parsed;
  if (/^(µg|μg|mcg|microgram)/.test(unit)) return parsed / 1000;
  if (unit.startsWith("g") || unit.startsWith("gram")) return parsed * 1000;

  return parsed;
}

export type StatedNutrition = {
  calories: number | null;
  fat: number | null;
  carbs: number | null;
  protein: number | null;
  /** Left out for a source that never states the other nutrients */
  extras?: object | null;
};

export type StoredNutrition = {
  calories?: number | null;
  fat?: string | null;
  carbs?: string | null;
  protein?: string | null;
  nutritionExtras?: ExtraNutrients | null;
};

// The columns: calories an integer, the macros numeric(6, 2).
const MAX_CALORIES = 2 ** 31 - 1;
const MAX_MACRO = 9999.99;

function storableCalories(value: number | null): number | null {
  const rounded = value != null && value >= 0 ? Math.round(value) : null;

  return rounded != null && rounded <= MAX_CALORIES ? rounded : null;
}

function storableMacro(value: number | null): string | null {
  const rounded = value != null && value >= 0 ? Math.round(value * 100) / 100 : null;

  return rounded != null && rounded <= MAX_MACRO ? rounded.toString() : null;
}

/** Stated nutrition per serving as a recipe stores it, dropping what it can't hold. Nothing
 * stated is nothing at all, and no extras for a source without them, so an overwrite keeps
 * the recipe's own. */
export function recipeNutritionOf({
  calories,
  fat,
  carbs,
  protein,
  extras,
}: StatedNutrition): StoredNutrition {
  const four = {
    calories: storableCalories(calories),
    fat: storableMacro(fat),
    carbs: storableMacro(carbs),
    protein: storableMacro(protein),
  };
  const known = knownExtras(extras);
  const hasExtras = Object.keys(known).length > 0;

  if (!hasExtras && Object.values(four).every((value) => value == null)) return {};
  if (extras === undefined) return four;

  return { ...four, nutritionExtras: hasExtras ? known : null };
}
