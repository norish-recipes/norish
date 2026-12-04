import { knownExtras } from "@norish/shared/contracts/nutrients";

/** The leading number of a stated value ("300 kcal", "25g", "12,5 g"), or null. */
export function parseNutritionValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  const match = value.trim().match(/^[\d.,]+/);
  const parsed = match ? Number.parseFloat(match[0].replace(",", ".")) : Number.NaN;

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
  if (unit.startsWith("µg") || unit.startsWith("mcg") || unit.startsWith("microgram")) {
    return parsed / 1000;
  }
  if (unit.startsWith("g") || unit.startsWith("gram")) return parsed * 1000;

  return parsed;
}

export type StatedNutrition = {
  calories: number | null;
  fat: number | null;
  carbs: number | null;
  protein: number | null;
  extras?: object | null;
};

/** Stated nutrition per serving as a recipe stores it: whole calories, the macros as text,
 * and the extras that are known, or null when none is. */
export function recipeNutritionOf({ calories, fat, carbs, protein, extras }: StatedNutrition) {
  const known = knownExtras(extras);

  return {
    calories: calories != null ? Math.round(calories) : null,
    fat: fat != null ? fat.toString() : null,
    carbs: carbs != null ? carbs.toString() : null,
    protein: protein != null ? protein.toString() : null,
    nutritionExtras: Object.keys(known).length > 0 ? known : null,
  };
}
