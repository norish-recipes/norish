import type { z } from "zod";

import type {
  PantryIngredientAddSchema,
  PantryIngredientEditSchema,
  PantryIngredientRemoveSchema,
  PantryIngredientSelectSchema,
  PantryIngredientUseUpSchema,
  PantrySuggestionSchema,
} from "@norish/shared/contracts/zod";

/** A Pantry Ingredient: one entry of a food the household has at home. */
export type PantryIngredientDto = z.output<typeof PantryIngredientSelectSchema>;
export type PantryIngredientAddInput = z.infer<typeof PantryIngredientAddSchema>;
export type PantryIngredientEditInput = z.infer<typeof PantryIngredientEditSchema>;
export type PantryIngredientUseUpInput = z.infer<typeof PantryIngredientUseUpSchema>;
export type PantryIngredientRemoveInput = z.infer<typeof PantryIngredientRemoveSchema>;
export type PantrySuggestionDto = z.output<typeof PantrySuggestionSchema>;
