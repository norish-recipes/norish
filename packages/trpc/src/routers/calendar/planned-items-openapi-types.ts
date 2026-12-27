import { z } from "zod";

import { clientMintedId, PlannedServingsSchema } from "@norish/shared/contracts/zod";
import { SharedPlanSchema } from "@norish/shared/lib/shared-plan";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

export const slotSchema = z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]);
export const itemTypeSchema = z.enum(["recipe", "note"]);
export const NOTE_HAS_NO_SERVINGS = "A note has no servings";

export const listItemsInput = z.object({
  startISO: z.string(),
  endISO: z.string(),
  /** Omitted: the reader's own plan alone. */
  plan: SharedPlanSchema.optional(),
});

// Explicit boundary types keep the emitted declarations portable: inferring
// them would name the injected `@norish/shared/node_modules/zod` copy (TS2742).
export type CreateItemInput = {
  id?: string;
  date: string;
  slot: z.infer<typeof slotSchema>;
  itemType: z.infer<typeof itemTypeSchema>;
  recipeId?: string;
  title?: string;
  servings?: number;
};

export const createItemInput: z.ZodType<CreateItemInput, CreateItemInput> = z
  .object({
    id: clientMintedId,
    date: z.string(),
    slot: slotSchema,
    itemType: itemTypeSchema,
    recipeId: z.uuid().optional(),
    title: z.string().optional(),
    servings: PlannedServingsSchema.optional(),
  })
  .refine((data) => data.itemType !== "recipe" || data.recipeId, {
    message: "recipeId is required for recipe items",
  })
  .refine((data) => data.itemType !== "note" || data.title, {
    message: "title is required for note items",
  })
  .refine((data) => data.itemType !== "note" || data.servings === undefined, {
    message: NOTE_HAS_NO_SERVINGS,
  });

/** `include=notes` also lists the notes planned in the range, not only recipes. */
export const listPlannedRecipesInput = z.object({
  include: z.enum(["notes"]).optional(),
});

const MAX_RANGE_DAYS = 366;

export const listPlannedRecipesRangeInput = z
  .object({ start: DateStringSchema, end: DateStringSchema, include: z.enum(["notes"]).optional() })
  .refine((v) => v.end >= v.start, { message: "end must not be before start" })
  .refine((v) => (Date.parse(v.end) - Date.parse(v.start)) / 86_400_000 < MAX_RANGE_DAYS, {
    message: `The range may span at most ${MAX_RANGE_DAYS} days`,
  });

export const plannedRecipeListItemSchema = z.object({
  id: z.uuid(),
  date: z.string(),
  slot: slotSchema,
  sortOrder: z.number().int(),
  itemType: itemTypeSchema,
  recipeId: z.uuid().nullable(),
  title: z.string().nullable(),
  version: z.number().int(),
  recipeName: z.string().nullable(),
  recipeImage: z.string().nullable(),
  servings: z.number().nullable().describe("The meal's servings: its own, else the recipe's"),
  recipeServings: z.number().nullable(),
  calories: z.number().nullable(),
});

export type CreatePlannedRecipeInput = {
  id?: string;
  date: string;
  slot: z.infer<typeof slotSchema>;
  recipeId?: string;
  title?: string;
  servings?: number;
};

export const createPlannedRecipeInputSchema: z.ZodType<
  CreatePlannedRecipeInput,
  CreatePlannedRecipeInput
> = z
  .object({
    id: clientMintedId,
    date: z.string(),
    slot: slotSchema,
    recipeId: z.uuid().optional(),
    title: z.string().trim().min(1).optional(),
    servings: PlannedServingsSchema.optional(),
  })
  .refine((v) => (v.recipeId === undefined) !== (v.title === undefined), {
    message: "Provide exactly one of recipeId or title",
  })
  .refine((v) => v.servings === undefined || v.recipeId !== undefined, {
    message: NOTE_HAS_NO_SERVINGS,
  });

export const plannedRecipeMutationOutputSchema = z.object({
  id: z.uuid(),
});

export const deletePlannedRecipeOutputSchema = z.object({
  success: z.boolean(),
  stale: z.boolean(),
});

export type PlannedRecipeListItem = z.infer<typeof plannedRecipeListItemSchema>;
