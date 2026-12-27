import { useRouter } from "expo-router";

import { afterPlanningStep } from "@norish/shared-react/calendar";
import { useReader } from "@norish/shared-react/reader";
import { getAfterPlanningPreference } from "@norish/shared/lib/user-preferences";

import { useAddAtOnceStarter, useAddToGroceriesRoute } from "../components/add-at-once-host";

/**
 * How a plan sheet leaves once it has planned: it closes, or, as the "after planning" choice asks,
 * is replaced by Add to groceries for the recipe, or closes and puts the lines on the list at once.
 */
export function usePlanExit() {
  const router = useRouter();
  const addAtOnce = useAddAtOnceStarter();
  const choice = getAfterPlanningPreference(useReader().user);
  const addToGroceries = useAddToGroceriesRoute();

  return (plannedRecipeId?: string, servings?: number, plannedItemId?: string) => {
    const step = plannedRecipeId
      ? afterPlanningStep(choice, plannedRecipeId, servings, plannedItemId)
      : null;

    if (!step) return router.back();

    if (step.addAtOnce) {
      router.back();
      addAtOnce(step.recipeId, step.servings, step.plannedItemId);

      return;
    }

    router.replace({
      pathname: addToGroceries,
      params: {
        recipeId: step.recipeId,
        ...(step.servings ? { servings: step.servings } : {}),
        ...(step.plannedItemId ? { plannedItemId: step.plannedItemId } : {}),
      },
    });
  };
}
