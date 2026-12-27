import { useConfirmRemovePlanned } from "@/hooks/use-confirm-remove-planned";
import { recipeRoute, TAB_ROUTES } from "@/lib/tab-routes";
import { useRouter } from "expo-router";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { isRecipeItem, ownServings } from "@norish/shared-react/calendar/todays-meals";

import type { TodayMenuAction } from "../utils/today-actions";

/**
 * What one Today card does and where it goes: the handlers for its menu and tap, and the
 * destination the long-press preview shows. Remove confirms, then is the shared mutation.
 */
export function useTodayActions(item: PlannedItemFromQuery) {
  const router = useRouter();
  const confirmRemove = useConfirmRemovePlanned();
  const isRecipe = isRecipeItem(item);

  const href = isRecipe
    ? recipeRoute(item.recipeId, "recipe", ownServings(item))
    : ("/calendar" as const);

  const handlers: Record<TodayMenuAction, () => void> = {
    open: () => (isRecipe ? router.push(href) : router.navigate("/calendar")),
    move: () =>
      router.push({
        pathname: TAB_ROUTES.recipes.move,
        params: { plannedItemId: item.id, date: item.date },
      }),
    remove: () => confirmRemove(item),
  };
  return { isRecipe, handlers, href };
}
