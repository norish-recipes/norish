import { createSelectSchema } from "drizzle-zod";
import z from "zod";

import { pantryIngredients } from "@norish/db-schema/schema";
import { foldName } from "@norish/shared/lib/fold-name";
import { PANTRY_AMOUNT_MAX, PANTRY_AMOUNT_MIN } from "@norish/shared/lib/pantry";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

import { clientMintedId } from "./common";

/** A Pantry Ingredient name is at most this long; the field that takes one stops there too. */
export const PANTRY_INGREDIENT_NAME_MAX_LENGTH = 100;

/**
 * A Pantry Ingredient's name: one to a hundred characters, with the whitespace
 * around it gone, and something left once it is folded — "!?" is punctuation,
 * not a name, and would match nothing in a Pantry.
 */
export const PantryIngredientNameSchema = z
  .string()
  .trim()
  .min(1, "Pantry ingredient name is required")
  .max(PANTRY_INGREDIENT_NAME_MAX_LENGTH)
  .refine((name) => foldName(name) !== "", "Pantry ingredient name is required");

/** A Pantry entry as read: its food, name, optional amount, unit, Expiry Date, and run-out flag. */
export const PantryIngredientSelectSchema = createSelectSchema(pantryIngredients)
  .omit({ createdAt: true, updatedAt: true, ingredientAliasId: true, householdId: true })
  .extend({
    amount: z.coerce.number().nullable(),
    name: z.string(),
    /**
     * The Ingredient's ancestors, nearest first: a Pantry Ingredient covers a
     * recipe line for any of them ("red onion" covers "onion"), never the
     * reverse.
     */
    ancestorIds: z.array(z.string()),
    /** The Ingredient's best spelling per language, for showing it in the viewer's. */
    localeNames: z.record(z.string(), z.string()),
  });

/** What an entry may say beside its food, within what its amount column holds. */
const PantryStockSchema = z.object({
  amount: z.number().min(PANTRY_AMOUNT_MIN).max(PANTRY_AMOUNT_MAX).nullable().optional(),
  unit: z.string().max(100).nullable().optional(),
  expiryDate: DateStringSchema.nullable().optional(),
});

/**
 * Adding to the Pantry: a client-minted id (ADR-0003) and either a name the
 * member typed, which the server resolves, or the food they picked, which it
 * keeps as picked.
 */
export const PantryIngredientAddSchema = z.union([
  PantryStockSchema.extend({
    id: clientMintedId,
    name: PantryIngredientNameSchema,
    /** Sent by the Pantry's own field alone: without it a comma starts the preparation. */
    splitCommas: z.boolean().optional(),
  }),
  // Picked off a recipe line, the line too: another household's food is read as the line reads.
  PantryStockSchema.extend({
    id: clientMintedId,
    ingredientId: z.uuid(),
    recipeIngredientId: z.uuid().optional(),
  }),
]);

/** One entry at the version the member saw: a later one refuses the write as stale (ADR-0004). */
export const PantryIngredientUseUpSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});

/** An edit of one entry; what it leaves out stays as it is. */
export const PantryIngredientEditSchema = PantryStockSchema.extend(
  PantryIngredientUseUpSchema.shape
);

/**
 * A food the household's own recipes use and its Pantry does not cover,
 * offered under "From your recipes": `recipeCount` is how many of those
 * recipes name it, each counted once.
 */
export const PantrySuggestionSchema = z.object({
  ingredientId: z.string(),
  name: z.string(),
  localeNames: z.record(z.string(), z.string()),
  recipeCount: z.number().int().positive(),
});

/** The entry that ranks a recipe up: its food, named per language, and when it expires. */
export const PantryExpiringSchema = PantryIngredientSelectSchema.pick({
  name: true,
  localeNames: true,
}).extend({ expiryDate: DateStringSchema });

/** Taking a food out of the Pantry, named by any one of its entries. */
export const PantryIngredientRemoveSchema = z.object({
  id: z.uuid(),
  /** Every entry the member saw, once: any other now is refused as stale. The 0.28 app sends none. */
  seen: z
    .array(PantryIngredientUseUpSchema)
    .refine(
      (seen) => new Set(seen.map(({ id }) => id)).size === seen.length,
      "Names an entry twice"
    )
    .optional(),
  /** An add of it was unanswered: an entry not there then was folded into another, not removed. */
  tentative: z.boolean().optional(),
});
