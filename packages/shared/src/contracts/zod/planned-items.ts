import { z } from "zod";

import { DateStringSchema } from "../../lib/validation/schemas";

export const slotSchema = z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]);

/** Where a plan holds an item: its day (no time zone) and slot. */
export const PlanPlaceSchema = z.object({ date: DateStringSchema, slot: slotSchema });

export type PlanPlace = z.infer<typeof PlanPlaceSchema>;

const plannedItemTypeSchema = z.enum(["recipe", "note"]);

/** A Planned Meal's own servings, positive as a recipe's are. */
export const PlannedServingsSchema = z.number().int().positive();

export const PlannedItemMoveInputSchema = z.object({
  itemId: z.uuid(),
  version: z.number().int().positive(),
  targetDate: DateStringSchema,
  targetSlot: slotSchema,
  /** Omitted: last in the target slot, as the server finds it. */
  targetIndex: z.number().int().min(0).optional(),
});

export const PlannedItemDeleteInputSchema = z.object({
  itemId: z.uuid(),
  version: z.number().int().positive(),
});

/** One edit of a planned item: whichever of its text, servings, day and slot changed. */
export const PlannedItemEditInputSchema = z.object({
  itemId: z.uuid(),
  version: z.number().int().positive(),
  title: z.string().min(1).optional(),
  date: DateStringSchema.optional(),
  slot: slotSchema.optional(),
  /** A recipe entry only; a note refuses them. */
  servings: PlannedServingsSchema.optional(),
});

/** What one edit writes: whichever of a planned item's text, servings, day and slot it names. */
export type PlannedItemEdit = Omit<
  z.infer<typeof PlannedItemEditInputSchema>,
  "itemId" | "version"
>;

/** Where an edit takes the item: undefined while its day and slot stay as they are. */
export function plannedItemEditTarget(item: PlanPlace, edit: PlannedItemEdit) {
  const target = { date: edit.date ?? item.date, slot: edit.slot ?? item.slot };

  return target.date !== item.date || target.slot !== item.slot ? target : undefined;
}

export const PlannedItemEventPayloadSchema = z.object({
  id: z.string(),
  /** The household whose plan the entry is on. */
  householdId: z.string(),
  date: z.string(),
  slot: slotSchema,
  sortOrder: z.number(),
  itemType: plannedItemTypeSchema,
  recipeId: z.string().nullable(),
  title: z.string().nullable(),
  userId: z.string().nullable(),
  version: z.number(),
});

export const PlannedItemWithRecipePayloadSchema = PlannedItemEventPayloadSchema.extend({
  /** The household of the shared entry it reads as one with, as the plan read answers it. */
  joinedHouseholdId: z.string().nullable(),
  recipeName: z.string().nullable(),
  recipeImage: z.string().nullable(),
  /** The meal's servings: its own, else the recipe's. */
  servings: z.number().nullable(),
  recipeServings: z.number().nullable(),
  calories: z.number().nullable(),
});

export const SlotItemSortUpdateSchema = z.object({
  id: z.string(),
  sortOrder: z.number(),
});

export type PlannedItemEventPayload = z.infer<typeof PlannedItemEventPayloadSchema>;
export type PlannedItemWithRecipePayload = z.infer<typeof PlannedItemWithRecipePayloadSchema>;
export type SlotItemSortUpdate = z.infer<typeof SlotItemSortUpdateSchema>;
