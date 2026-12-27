import type { AddToGroceriesRoute } from "@/lib/tab-routes";
import type { ReactNode } from "react";
import { createContext, use, useState } from "react";
import { mealGroceriesParams } from "@/lib/add-to-groceries";
import { useRouter } from "expo-router";

import type { MealGroceries } from "@norish/shared-react/calendar";
import { plannedServings } from "@norish/shared-react/calendar";
import { useAddAtOnce } from "@norish/shared-react/groceries";
import { useRecipeFoodsToBuy, useRecipeQuery } from "@norish/shared-react/recipes";

type AddAtOnce = {
  start: (meal: MealGroceries) => void;
  addToGroceries: AddToGroceriesRoute;
};

const AddAtOnceContext = createContext<AddAtOnce | null>(null);

function useHost() {
  const host = use(AddAtOnceContext);

  if (!host) throw new Error("useAddAtOnceStarter must be used within AddAtOnceHost");

  return host;
}

/** Puts a recipe's lines to buy on the list without showing the sheet; see `AddAtOnceHost`. */
export const useAddAtOnceStarter = () => useHost().start;

/** The Add to groceries of the stack the host sits in, which its plan sheets open. */
export const useAddToGroceriesRoute = () => useHost().addToGroceries;

function AddAtOnce({
  meal,
  originalServings,
  onDone,
}: {
  meal: MealGroceries;
  originalServings: number;
  onDone: () => void;
}) {
  const { recipeId, plannedItemId } = meal;
  const mealServings = meal.servings ?? originalServings;
  const router = useRouter();
  const addToGroceries = useAddToGroceriesRoute();

  const { scaledIngredients, servings, isLoading } = useRecipeFoodsToBuy(
    recipeId,
    originalServings,
    mealServings
  );

  useAddAtOnce({
    lines: scaledIngredients,
    linesReady: !isLoading,
    plannedMeal: plannedItemId ? { id: plannedItemId, servings, mealServings } : undefined,
    quiet: meal.hasToast,
    onDone,
    // A Pantry that cannot be read opens the sheet, as on web.
    onOpenChange: (open) => {
      if (open) router.push({ pathname: addToGroceries, params: mealGroceriesParams(meal) });
    },
  });

  return null;
}

/** Waits for the recipe, as web does: the lines are read once, at the planned meal's servings. */
function PlannedAddAtOnce({ meal, onDone }: { meal: MealGroceries; onDone: () => void }) {
  const { recipe } = useRecipeQuery(meal.recipeId);

  return recipe ? (
    <AddAtOnce meal={meal} originalServings={plannedServings(recipe)} onDone={onDone} />
  ) : null;
}

/**
 * Hosts "add at once" after planning. A plan sheet closes as it plans, so what adds the lines
 * lives above the sheets and outlives them. `addToGroceries` is its stack's own sheet.
 */
export function AddAtOnceHost({
  addToGroceries,
  children,
}: {
  addToGroceries: AddToGroceriesRoute;
  children: ReactNode;
}) {
  const [pending, setPending] = useState<{ key: number; meal: MealGroceries } | null>(null);

  return (
    <AddAtOnceContext
      value={{
        start: (meal) => setPending((prev) => ({ key: (prev?.key ?? 0) + 1, meal })),
        addToGroceries,
      }}
    >
      {children}
      {pending ? (
        <PlannedAddAtOnce key={pending.key} meal={pending.meal} onDone={() => setPending(null)} />
      ) : null}
    </AddAtOnceContext>
  );
}
