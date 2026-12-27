import { useState } from "react";

import type { RecipeCategory, Slot } from "@norish/shared/contracts";
import { dateKey } from "@norish/shared/lib/helpers";

import type { MealGroceries } from "./after-planning";
import type { JustPlanned } from "./types";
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
  /** Closes the planning sheet, as an item is planned; one from a recipe comes with it. */
  close: (planned?: MealGroceries) => void;
  /** Runs after an item is planned from a recipe. */
  onPlanned?: (planned: MealGroceries) => void;
  /** Runs after a random recipe is planned at once, to offer its servings. */
  onRandomPlanned?: (planned: RandomPlanned) => void;
};

type RandomPick = { id: string; name: string; servings: number | null };

export type RandomPlanned = {
  itemId: string;
  name: string;
  servings: number;
  /** Saves the planned meal's servings, unless they are the saved ones. */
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
  const { planRecipe, planNote, savePlannedServings } = useCalendarMutations();
  const [isRandomLoading, setIsRandomLoading] = useState(false);
  const day = dateKey(date);

  const plan = (recipeId: string, target: Slot, servings?: number, offersServings = false) => {
    const item = planRecipe(day, target, recipeId, servings);

    const planned = {
      recipeId,
      servings,
      plannedItemId: item?.id,
      hasToast: offersServings && item ? true : undefined,
    };

    close(planned);
    onPlanned?.(planned);

    return item;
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
          const asked = servingsToPlan(undefined, result.servings);
          const item = plan(result.id, slot, asked, onRandomPlanned !== undefined);

          if (!item) return;
          const servings = asked ?? 1;
          // Each save starts from the meal the last one left.
          let held = Promise.resolve<JustPlanned>({ ...item, servings });

          onRandomPlanned?.({
            itemId: item.id,
            name: result.name,
            servings,
            setServings: (next) => {
              held = held.then((meal) =>
                meal.servings === next ? meal : savePlannedServings(meal, next)
              );
            },
          });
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
