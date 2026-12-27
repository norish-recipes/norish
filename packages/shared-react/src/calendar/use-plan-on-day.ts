import type { Slot } from "@norish/shared/contracts";

import { useCalendarMutations } from "./use-calendar-mutations";

type PlanOnDayOptions = {
  /** The recipe being planned; nothing is planned until it has loaded. */
  recipe: { id: string } | null | undefined;
  /** Closes the planning calendar, as the recipe is planned. */
  close: (plannedRecipeId?: string, servings?: number, plannedItemId?: string) => void;
  /** Runs after the recipe is planned, with its id and the planned item's. */
  onPlanned?: (recipeId: string, servings?: number, plannedItemId?: string) => void;
};

/** The plan step of a planning calendar: the known recipe goes on a day's slot. Offline it queues in the Outbox. */
export function usePlanOnDay({ recipe, close, onPlanned }: PlanOnDayOptions) {
  const { planRecipe } = useCalendarMutations();

  return (dayKey: string, slot: Slot, servings?: number) => {
    if (!recipe) return;
    const item = planRecipe(dayKey, slot, recipe.id, servings);
    close(recipe.id, servings, item?.id);
    onPlanned?.(recipe.id, servings, item?.id);
  };
}
