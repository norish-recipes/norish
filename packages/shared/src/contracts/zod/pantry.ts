import { createSelectSchema } from "drizzle-zod";
import z from "zod";

import { pantryIngredients } from "@norish/db-schema/schema";
import { barcodeKey } from "@norish/shared/lib/barcode";
import { foldName } from "@norish/shared/lib/fold-name";
import {
  PANTRY_AMOUNT_MAX,
  PANTRY_AMOUNT_MIN,
  PANTRY_SAVE_ENTRIES_MAX,
} from "@norish/shared/lib/pantry";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

import { clientMintedId } from "./common";

/** A Pantry Ingredient name is at most this long; the field that takes one stops there too. */
/** `data.refusal` of `pantry.readPhoto` where the server's AI model may not read images. */
export const MODEL_MAY_NOT_READ_IMAGES_REFUSAL = "model_may_not_read_images";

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

/** A code read off a pack, as `barcodeKey` keys it: an EAN-13, EAN-8, UPC-A or UPC-E, nothing else. */
const BarcodeSchema = z
  .string()
  .max(32)
  .transform((text, ctx) => {
    const code = barcodeKey(text);

    if (code === null) ctx.addIssue({ code: "custom", message: "Not a barcode" });

    return code ?? z.NEVER;
  });

/** What a scanned pack's add teaches the household (ADR-0042): its code, and the size of one pack
 * as the member typed it, sent only where nothing gave one. */
const teachesShape = {
  barcode: z
    .object({
      code: BarcodeSchema,
      size: z
        .object({
          amount: z.number().min(PANTRY_AMOUNT_MIN).max(PANTRY_AMOUNT_MAX),
          unit: z.string().max(100).nullable(),
        })
        .optional(),
    })
    .optional(),
};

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
    /** Sent for a To add row: its name is one food, split nowhere. */
    oneFood: z.boolean().optional(),
    ...teachesShape,
  }),
  // Picked off a recipe line, the line too: another household's food is read as the line reads.
  PantryStockSchema.extend({
    id: clientMintedId,
    ingredientId: z.uuid(),
    recipeIngredientId: z.uuid().optional(),
    ...teachesShape,
  }),
]);

/** Reading a scanned code for the member's household. */
export const PantryBarcodeReadSchema = z.object({ code: BarcodeSchema });

/** One entry changed, at the version it was first changed at: a later one refuses the whole save
 * (ADR-0004). What the edit leaves out stays as it is. */
const PantryEntryChangeSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  edit: PantryStockSchema.optional(),
  /** Used up or thrown away: a food's last entry stays as run out. */
  used: z.boolean().optional(),
});

/** Everything a member changed of one food, applied together or not at all. */
export const PantryFoodSaveSchema = z.object({
  /** Any entry of the food. */
  id: z.uuid(),
  entries: z
    .array(PantryEntryChangeSchema)
    .max(PANTRY_SAVE_ENTRIES_MAX)
    .refine(
      (entries) => new Set(entries.map(({ id }) => id)).size === entries.length,
      "Names an entry twice"
    ),
  /** What a run-out food is restocked with, under a client-minted id (ADR-0003). Its Ingredient finds
   * the food where a housemate's restock took the place of every entry named. */
  restock: PantryStockSchema.extend({
    id: z.uuid(),
    ingredientId: z.uuid().optional(),
  }).optional(),
  /** Takes the food out, refused where its entries are no longer those in `entries`. */
  remove: z.boolean().optional(),
});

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

/** Takes the whole food out of the Pantry, every entry of it, named by the id of any one. */
export const PantryIngredientRemoveSchema = z.object({ id: z.uuid() });
