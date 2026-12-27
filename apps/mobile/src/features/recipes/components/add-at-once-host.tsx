import type { AddToGroceriesRoute } from "@/lib/tab-routes";
import type { ReactNode } from "react";
import { createContext, use, useState } from "react";
import { useRouter } from "expo-router";

import { plannedServings } from "@norish/shared-react/calendar";
import { useAddAtOnce } from "@norish/shared-react/groceries";
import { useRecipeFoodsToBuy, useRecipeQuery } from "@norish/shared-react/recipes";

type AddAtOnce = {
  start: (recipeId: string, servings?: number, plannedItemId?: string) => void;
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
  recipeId,
  originalServings,
  mealServings,
  plannedItemId,
  onDone,
}: {
  recipeId: string;
  originalServings: number;
  mealServings?: number;
  plannedItemId?: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const addToGroceries = useAddToGroceriesRoute();

  const { scaledIngredients, servings, isLoading } = useRecipeFoodsToBuy(
    recipeId,
    originalServings,
    mealServings ?? originalServings
  );

  useAddAtOnce({
    lines: scaledIngredients,
    linesReady: !isLoading,
    plannedMeal: plannedItemId ? { id: plannedItemId, servings } : undefined,
    onDone,
    // A Pantry that cannot be read opens the sheet, as on web.
    onOpenChange: (open) => {
      if (open)
        router.push({
          pathname: addToGroceries,
          params: {
            recipeId,
            ...(mealServings ? { servings: mealServings } : {}),
            ...(plannedItemId ? { plannedItemId } : {}),
          },
        });
    },
  });

  return null;
}

/** Waits for the recipe, as web does: the lines are read once, at the planned meal's servings. */
function PlannedAddAtOnce({
  recipeId,
  mealServings,
  plannedItemId,
  onDone,
}: {
  recipeId: string;
  mealServings?: number;
  plannedItemId?: string;
  onDone: () => void;
}) {
  const { recipe } = useRecipeQuery(recipeId);

  return recipe ? (
    <AddAtOnce
      mealServings={mealServings}
      originalServings={plannedServings(recipe)}
      plannedItemId={plannedItemId}
      recipeId={recipeId}
      onDone={onDone}
    />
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
  const [pending, setPending] = useState<{
    key: number;
    recipeId: string;
    servings?: number;
    plannedItemId?: string;
  } | null>(null);

  return (
    <AddAtOnceContext
      value={{
        start: (recipeId, servings, plannedItemId) =>
          setPending((prev) => ({ key: (prev?.key ?? 0) + 1, recipeId, servings, plannedItemId })),
        addToGroceries,
      }}
    >
      {children}
      {pending ? (
        <PlannedAddAtOnce
          key={pending.key}
          mealServings={pending.servings}
          plannedItemId={pending.plannedItemId}
          recipeId={pending.recipeId}
          onDone={() => setPending(null)}
        />
      ) : null}
    </AddAtOnceContext>
  );
}
