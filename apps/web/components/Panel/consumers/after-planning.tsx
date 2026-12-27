"use client";

import type { ReactNode } from "react";
import MiniGroceries from "@/components/Panel/consumers/mini-groceries";

import type { MealGroceries, Planned } from "@norish/shared-react/calendar";
import {
  plannedServings,
  useAfterPlanning as useSharedAfterPlanning,
} from "@norish/shared-react/calendar";
import { useRecipeQuery } from "@norish/shared-react/recipes";

/**
 * The groceries for a recipe just planned, at the planned meal's servings: the
 * panel waits for the recipe, since it reads them only once.
 */
function PlannedGroceries({
  recipeId,
  servings: mealServings,
  plannedItemId,
  hasToast,
  addAtOnce,
  open,
  onOpenChange,
}: Omit<Planned, "key"> & { onOpenChange: (open: boolean) => void }) {
  const { recipe } = useRecipeQuery(recipeId);

  if (!recipe) return null;

  const servings = plannedServings(recipe);

  return (
    <MiniGroceries
      addAtOnce={addAtOnce}
      initialServings={mealServings ?? servings}
      open={open}
      originalServings={servings}
      plannedItemId={plannedItemId}
      quiet={hasToast}
      recipeId={recipeId}
      onOpenChange={onOpenChange}
    />
  );
}

/**
 * What happens once a recipe is planned, as the user chose in Preferences:
 * nothing, the groceries panel for it (the default), or its lines to buy
 * straight onto the list. A planning panel closes as it plans, so whoever
 * hosts it renders `afterPlanningPanel`, which outlives it.
 */
export function useAfterPlanning(): {
  afterPlanning: (meal: MealGroceries) => void;
  afterPlanningPanel: ReactNode;
} {
  const { afterPlanning, planned, setOpen } = useSharedAfterPlanning();

  return {
    afterPlanning,
    afterPlanningPanel: planned ? (
      <PlannedGroceries
        key={planned.key}
        addAtOnce={planned.addAtOnce}
        hasToast={planned.hasToast}
        open={planned.open}
        plannedItemId={planned.plannedItemId}
        recipeId={planned.recipeId}
        servings={planned.servings}
        onOpenChange={setOpen}
      />
    ) : null,
  };
}
