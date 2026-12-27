import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { ownServings } from "@norish/shared-react/calendar/todays-meals";

/** A planned recipe's page, at the meal's servings where they are not the recipe's. */
export function plannedRecipePath(item: PlannedItemFromQuery & { recipeId: string }) {
  const servings = ownServings(item);

  return `/recipes/${item.recipeId}${servings ? `?servings=${servings}` : ""}`;
}
