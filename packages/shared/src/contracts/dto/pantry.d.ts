import type { z } from "zod";

import type {
  PantryExpiringSchema,
  PantryIngredientAddSchema,
  PantryIngredientRemoveSchema,
  PantryIngredientSelectSchema,
  PantrySuggestionSchema,
} from "@norish/shared/contracts/zod";

/** A Pantry Ingredient: one entry of a food the household has at home. */
export type PantryIngredientDto = z.output<typeof PantryIngredientSelectSchema>;
export type PantryIngredientAddInput = z.infer<typeof PantryIngredientAddSchema>;
export type PantryIngredientRemoveInput = z.infer<typeof PantryIngredientRemoveSchema>;
export type PantryExpiringDto = z.output<typeof PantryExpiringSchema>;
export type PantrySuggestionDto = z.output<typeof PantrySuggestionSchema>;
