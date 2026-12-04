/**
 * Nutrition parsing utilities for JSON-LD recipe normalization.
 *
 * Extracts and normalizes nutrition information from Schema.org Recipe nodes.
 */
import type { ExtraNutrients } from "@norish/shared/contracts/nutrients";
import {
  parseMilligrams,
  parseNutritionValue,
  recipeNutritionOf,
} from "@norish/shared/lib/nutrition-values";

export interface ParsedNutrition {
  calories: number | null;
  fat: string | null;
  carbs: string | null;
  protein: string | null;
  /** The other nutrients the source states, per serving; null where it states none. */
  extras: ExtraNutrients | null;
}

/**
 * Extract nutrition information from a JSON-LD recipe node.
 *
 * Supports Schema.org NutritionInformation with fields like:
 * - calories / calorieContent
 * - fatContent / fat
 * - carbohydrateContent / carbs
 * - proteinContent / protein
 *
 * @param json - The JSON-LD recipe node
 * @returns Parsed nutrition object with all fields (null if not available)
 */
export function extractNutrition(json: unknown): ParsedNutrition {
  const defaultResult: ParsedNutrition = {
    calories: null,
    fat: null,
    carbs: null,
    protein: null,
    extras: null,
  };

  if (!json || typeof json !== "object") return defaultResult;

  const node = json as Record<string, unknown>;
  const nutrition = node.nutrition;

  if (!nutrition || typeof nutrition !== "object") return defaultResult;

  const nutritionObj = nutrition as Record<string, unknown>;

  const { nutritionExtras, ...four } = recipeNutritionOf({
    calories: parseNutritionValue(nutritionObj.calories ?? nutritionObj.calorieContent),
    fat: parseNutritionValue(nutritionObj.fatContent ?? nutritionObj.fat),
    carbs: parseNutritionValue(nutritionObj.carbohydrateContent ?? nutritionObj.carbs),
    protein: parseNutritionValue(nutritionObj.proteinContent ?? nutritionObj.protein),
    extras: {
      saturatedFat: parseNutritionValue(
        nutritionObj.saturatedFatContent ?? nutritionObj.saturatedFat
      ),
      transFat: parseNutritionValue(nutritionObj.transFatContent ?? nutritionObj.transFat),
      sugars: parseNutritionValue(nutritionObj.sugarContent ?? nutritionObj.sugars),
      fiber: parseNutritionValue(nutritionObj.fiberContent ?? nutritionObj.fiber),
      cholesterol: parseMilligrams(nutritionObj.cholesterolContent ?? nutritionObj.cholesterol),
      sodium: parseMilligrams(nutritionObj.sodiumContent ?? nutritionObj.sodium),
    },
  });

  return { ...defaultResult, ...four, extras: nutritionExtras ?? null };
}
