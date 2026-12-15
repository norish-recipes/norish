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
/** A scanned pack's code, and the size of one pack where the member is the first to say it. */
export type PantryBarcodeInput = NonNullable<PantryIngredientAddInput["barcode"]>;
export type PantryFoodSaveInput = z.infer<typeof PantryFoodSaveSchema>;
export type PantryExpiringDto = z.output<typeof PantryExpiringSchema>;
export type PantrySuggestionDto = z.output<typeof PantrySuggestionSchema>;

/** A scanned code's food and pack size for the household: a food with an id is added as picked,
 * a bare name as typed, a null food asks the member. */
export interface PantryBarcodeDto {
  food:
    | { ingredientId: string; name: string; localeNames: Record<string, string> }
    | { name: string }
    | null;
  amount: number | null;
  unit: string | null;
}
