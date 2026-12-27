import { useState } from "react";

import type { RecipeCategory, Slot } from "@norish/shared/contracts";
import { dateKey } from "@norish/shared/lib/helpers";

import { servingsToPlan } from "./todays-meals";
import { useCalendarMutations } from "./use-calendar-mutations";

/** The recipe category a slot's Random recipe draws from. */
const SLOT_TO_CATEGORY: Record<Slot, RecipeCategory> = {
  Breakfast: "Breakfast",
  Lunch: "Lunch",
  Dinner: "Dinner",
  Snack: "Snack",
};

type SlotPlanningOptions = {
  date: Date;
  /** The slot being filled; without one, a note or a random pick has no home. */
  slot?: Slot;
  /** Passed in because a domain imports no other: `useRandomRecipe` lives in recipes. */
  getRandomRecipe: (category: RecipeCategory) => Promise<RandomPick | null>;
  /** Closes the planning sheet, as an item is planned; a recipe's id and servings come with it. */
  close: (plannedRecipeId?: string, servings?: number) => void;
  /** Runs after an item is planned from a recipe, with its id and the servings asked for. */
  onPlanned?: (recipeId: string, servings?: number) => void;
  /** Runs after a random recipe is planned at once, to offer its servings. */
  onRandomPlanned?: (planned: RandomPlanned) => void;
};

type RandomPick = { id: string; name: string; servings: number | null };

export type RandomPlanned = {
  itemId: string;
  name: string;
  servings: number;
  /** Changes the planned meal's servings. */
  setServings: (servings: number) => void;
};

/**
 * What a planning sheet does for one day: plan a picked recipe, a random one for the slot, or a
 * note. Every write is the shared calendar mutation, so offline it queues in the Outbox.
 */
export function useSlotPlanning({
  date,
  slot,
  getRandomRecipe,
  close,
  onPlanned,
  onRandomPlanned,
}: SlotPlanningOptions) {
  const { planRecipe, planNote, saveItem } = useCalendarMutations();
  const [isRandomLoading, setIsRandomLoading] = useState(false);
  const day = dateKey(date);

  const plan = (recipeId: string, target: Slot, servings?: number) => {
    const itemId = planRecipe(day, target, recipeId, servings);

    close(recipeId, servings);
    onPlanned?.(recipeId, servings);

    return itemId;
  };

  return {
    isRandomLoading,
    planRecipe: (recipe: { id: string }, target: Slot, servings?: number) => {
      plan(recipe.id, target, servings);
    },
    planRandom: () => {
      if (!slot) return Promise.resolve();
      setIsRandomLoading(true);

      return getRandomRecipe(SLOT_TO_CATEGORY[slot])
        .then((result) => {
          if (!result) return;
          const itemId = plan(result.id, slot, servingsToPlan(undefined, result.servings));

          if (itemId) {
            onRandomPlanned?.({
              itemId,
              name: result.name,
              servings: result.servings ?? 1,
              setServings: (servings) => saveItem(itemId, { servings }),
            });
          }
        })
        .finally(() => setIsRandomLoading(false));
    },
    /** A note for `target`, or for the sheet's own slot; blank text plans nothing. */
    planNote: (text: string, target = slot) => {
      const title = text.trim();

      if (!title || !target) return;
      planNote(day, target, title);
      close();
    },
  };
}
