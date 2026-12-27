import type { MealGroceries } from "@norish/shared-react/calendar";

/** The servings the sheet opens at: the route's, when it is a positive number, else the recipe's. */
export function groceriesStartServings(param: string | undefined, fallback: number): number {
  const parsed = Number(param);

  return param && Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** The Add to groceries params for a planned meal, on whichever tab's stack; what it lacks is left out. */
export const mealGroceriesParams = ({ recipeId, servings, plannedItemId }: MealGroceries) => ({
  recipeId,
  ...(servings ? { servings } : {}),
  ...(plannedItemId ? { plannedItemId } : {}),
});
