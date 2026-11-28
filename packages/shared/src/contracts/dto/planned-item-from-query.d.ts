import type { Slot } from "./planned-item";

export type PlannedItemFromQuery = {
  id: string;
  /** The household whose plan it is on: the reader's own, or one sharing its plan with it. */
  householdId: string;
  /** Another household's entry it was added from; null for one planned here. */
  sourcePlannedItemId: string | null;
  userId: string | null;
  date: string;
  slot: Slot;
  sortOrder: number;
  itemType: "recipe" | "note";
  recipeId: string | null;
  title: string | null;
  recipeName: string | null;
  recipeImage: string | null;
  servings: number | null;
  calories: number | null;
  version: number;
  /** Only the reader's own entries carry these: a shared plan's carry what they show. */
  createdAt?: Date;
  updatedAt?: Date;
};
