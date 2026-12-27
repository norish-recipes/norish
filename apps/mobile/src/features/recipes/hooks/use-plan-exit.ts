import { mealGroceriesParams } from "@/lib/add-to-groceries";
import { useRouter } from "expo-router";

import type { MealGroceries } from "@norish/shared-react/calendar";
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

  return (planned?: MealGroceries) => {
    const step = planned ? afterPlanningStep(choice, planned) : null;

    if (!planned || !step) return router.back();

    if (step.addAtOnce) {
      router.back();
      addAtOnce(planned);

      return;
    }

    router.replace({ pathname: addToGroceries, params: mealGroceriesParams(planned) });
  };
}
