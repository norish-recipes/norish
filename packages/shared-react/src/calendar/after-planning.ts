import { useState } from "react";

import { getAfterPlanningPreference } from "@norish/shared/lib/user-preferences";

import { useReader } from "../reader";

/** A planned recipe whose groceries are to be added. */
export type MealGroceries = {
  recipeId: string;
  /** The planned meal's own servings, when it was given any. */
  servings?: number;
  /** The Planned Meal its groceries follow. */
  plannedItemId?: string;
  /** Its own toast is up, which "added" would cover: one shows at a time. */
  hasToast?: boolean;
};

export type Planned = MealGroceries & {
  key: number;
  addAtOnce: boolean;
  open: boolean;
};

/** What the "after planning" choice asks for once a recipe is planned; nothing for "nothing". */
export function afterPlanningStep(
  choice: ReturnType<typeof getAfterPlanningPreference>,
  meal: MealGroceries
): Omit<Planned, "key"> | null {
  if (choice === "nothing") return null;

  return { ...meal, addAtOnce: choice === "addGroceries", open: choice === "openGroceries" };
}

/** The servings the groceries for a planned recipe start from: its own. */
export function plannedServings(recipe: { servings?: number | null }) {
  return recipe.servings || 1;
}

/** What follows planning, per Preferences: nothing, the groceries panel (default) or its lines
 * onto the list; the planning panel closes as it plans, so its host renders `planned`. */
export function useAfterPlanning(): {
  afterPlanning: (meal: MealGroceries) => void;
  planned: Planned | null;
  setOpen: (open: boolean) => void;
} {
  const choice = getAfterPlanningPreference(useReader().user);
  const [planned, setPlanned] = useState<Planned | null>(null);

  return {
    afterPlanning: (meal) => {
      const step = afterPlanningStep(choice, meal);

      if (step) setPlanned((prev) => ({ key: (prev?.key ?? 0) + 1, ...step }));
    },
    planned,
    setOpen: (open) => setPlanned((prev) => prev && { ...prev, open }),
  };
}
