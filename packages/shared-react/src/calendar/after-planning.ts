import { useState } from "react";

import { getAfterPlanningPreference } from "@norish/shared/lib/user-preferences";

import { useReader } from "../reader";

export type Planned = {
  key: number;
  recipeId: string;
  /** The planned meal's own servings, when it was given any. */
  servings?: number;
  /** The Planned Meal its groceries follow. */
  plannedItemId?: string;
  addAtOnce: boolean;
  open: boolean;
};

/** What the "after planning" choice asks for once a recipe is planned; nothing for "nothing". */
export function afterPlanningStep(
  choice: ReturnType<typeof getAfterPlanningPreference>,
  recipeId: string,
  servings?: number,
  plannedItemId?: string
): Omit<Planned, "key"> | null {
  if (choice === "nothing") return null;

  const addAtOnce = choice === "addGroceries";

  return { recipeId, servings, plannedItemId, addAtOnce, open: choice === "openGroceries" };
}

/** The servings the groceries for a planned recipe start from: its own. */
export function plannedServings(recipe: { servings?: number | null }) {
  return recipe.servings || 1;
}

/** What follows planning, per Preferences: nothing, the groceries panel (default) or its lines
 * onto the list; the planning panel closes as it plans, so its host renders `planned`. */
export function useAfterPlanning(): {
  afterPlanning: (recipeId: string, servings?: number, plannedItemId?: string) => void;
  planned: Planned | null;
  setOpen: (open: boolean) => void;
} {
  const choice = getAfterPlanningPreference(useReader().user);
  const [planned, setPlanned] = useState<Planned | null>(null);

  return {
    afterPlanning: (recipeId, servings, plannedItemId) => {
      const step = afterPlanningStep(choice, recipeId, servings, plannedItemId);

      if (step) setPlanned((prev) => ({ key: (prev?.key ?? 0) + 1, ...step }));
    },
    planned,
    setOpen: (open) => setPlanned((prev) => prev && { ...prev, open }),
  };
}
