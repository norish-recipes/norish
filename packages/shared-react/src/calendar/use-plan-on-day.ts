import type { Slot } from "@norish/shared/contracts";

import type { MealGroceries } from "./after-planning";
import { useCalendarMutations } from "./use-calendar-mutations";

type PlanOnDayOptions = {
  /** The recipe being planned; nothing is planned until it has loaded. */
  recipe: { id: string } | null | undefined;
  /** Closes the planning calendar, as the recipe is planned. */
  close: (planned?: MealGroceries) => void;
  /** Runs after the recipe is planned. */
  onPlanned?: (planned: MealGroceries) => void;
};

/** The plan step of a planning calendar: the known recipe goes on a day's slot. Offline it queues in the Outbox. */
export function usePlanOnDay({ recipe, close, onPlanned }: PlanOnDayOptions) {
  const { planRecipe } = useCalendarMutations();

  return (dayKey: string, slot: Slot, servings?: number) => {
    if (!recipe) return;
    const item = planRecipe(dayKey, slot, recipe.id, servings);
    const planned = { recipeId: recipe.id, servings, plannedItemId: item?.id };

    close(planned);
    onPlanned?.(planned);
  };
}
