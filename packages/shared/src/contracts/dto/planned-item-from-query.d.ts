import type { Slot } from "./planned-item";

export type PlannedItemFromQuery = {
  id: string;
  /** The household whose plan it is on: the reader's own, or one sharing its plan with it. */
  householdId: string;
  /** An own entry's: the household of the shared entry it was added from, while that one shows
   * on its day and slot through a live share; else null. */
  joinedHouseholdId: string | null;
  userId: string | null;
  date: string;
  slot: Slot;
  sortOrder: number;
  itemType: "recipe" | "note";
  recipeId: string | null;
  title: string | null;
  recipeName: string | null;
  recipeImage: string | null;
  /** The meal's servings: its own, else the recipe's. */
  servings: number | null;
  /** The recipe's, what its amounts are for. */
  recipeServings: number | null;
  calories: number | null;
  version: number;
  /** Only the reader's own entries carry these: a shared plan's carry what they show. */
  createdAt?: Date;
  updatedAt?: Date;
};
