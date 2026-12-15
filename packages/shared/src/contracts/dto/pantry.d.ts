import type { z } from "zod";

import type {
  PantryExpiringSchema,
  PantryFoodSaveSchema,
  PantryIngredientAddSchema,
  PantryIngredientSelectSchema,
  PantrySuggestionSchema,
} from "@norish/shared/contracts/zod";

/** A Pantry Ingredient: one entry of a food the household has at home. */
export type PantryIngredientDto = z.output<typeof PantryIngredientSelectSchema>;
export type PantryIngredientAddInput = z.infer<typeof PantryIngredientAddSchema>;
export type PantryFoodSaveInput = z.infer<typeof PantryFoodSaveSchema>;
export type PantryExpiringDto = z.output<typeof PantryExpiringSchema>;
export type PantrySuggestionDto = z.output<typeof PantrySuggestionSchema>;

/**
 * What a scanned code means to the household (`pantry.readBarcode`): the food a row adds and the
 * pack's size. A food with an `ingredientId` is added as picked; one with only a `name` is added as
 * typed, which resolves it; a null food asks the member. The add takes the code to teach it.
 */
export interface PantryBarcodeDto {
  food:
    | { ingredientId: string; name: string; localeNames: Record<string, string> }
    | { name: string }
    | null;
  amount: number | null;
  unit: string | null;
}
