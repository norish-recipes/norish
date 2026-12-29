import type { UseQueryResult } from "@tanstack/react-query";
import { useQueries, useQueryClient } from "@tanstack/react-query";

import type { FullRecipeDTO } from "@norish/shared/contracts";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { RecipesRealtime } from "@norish/shared/contracts/realtime/recipes";
import type { GroceryIngredient } from "@norish/shared/lib/grocery-lines";
import type { FoodToBuy, LineReadings } from "@norish/shared/lib/line-foods";
import { extractLinkedRecipeIds, isGroceryIngredient } from "@norish/shared/lib/grocery-lines";
import { foodsToBuy, linesAsRead } from "@norish/shared/lib/line-foods";

import type { SystemScopedIngredientDto } from "./use-recipe-ingredients";
import type { ScaledIngredient } from "./use-servings-scaler";
import { useConnectivity } from "../offline/react/connectivity";
import { useOverdue } from "../offline/react/use-overdue";
import { olderThanHeld } from "../offline/version-order";
import { useRights } from "../reader/use-permissions";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { selectIngredientsForSystem } from "./use-recipe-ingredients";
import { scaledToBuy } from "./use-servings-scaler";

/** A meal's foods to buy at its servings; none while they are read, or where its recipe can't be. */
export type MealFoods = {
  state: "ready" | "loading" | "unreadable";
  foods: Array<ScaledIngredient<FoodToBuy<GroceryIngredient>>>;
  /** Shown without a linked recipe, or how its lines read, which may still come. */
  isPartial?: boolean;
};

/** What a recipe has to buy at its own servings, or why it has none. */
type RecipeFoods =
  | "unreadable"
  | "loading"
  | { servings: number; foods: Array<FoodToBuy<GroceryIngredient>>; isPartial: boolean };

/** Each read's answer; with none held, whether it `failed` or is still waited for. */
const answers = <T>(reads: UseQueryResult<T, unknown>[]) =>
  reads.map(({ data, isError, fetchStatus }) => ({
    data,
    failed: data === undefined && (isError || fetchStatus === "paused"),
    isWaiting: data === undefined && !isError && fetchStatus === "fetching",
  }));

const linesOf = (recipe: FullRecipeDTO, system: string | null) =>
  selectIngredientsForSystem(
    recipe.recipeIngredients as SystemScopedIngredientDto[],
    system,
    recipe.systemUsed
  ) as GroceryIngredient[];

/** The foods to buy for each of these meals, read and joined as `useRecipeFoodsToBuy` does for one. */
export function useMealFoods(
  meals: ReadonlyArray<{ recipeId: string | null; servings: number }>
): MealFoods[] {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { outOfView } = useRights();
  const { isOffline } = useConnectivity();
  const ids = [...new Set(meals.flatMap((meal) => meal.recipeId ?? []))];
  const recipes = useQueries({
    queries: ids.map((id) => trpc.recipes.get.queryOptions({ id })),
    combine: answers,
  });
  const linkedOf = recipes.map(({ data }) =>
    data ? extractLinkedRecipeIds(linesOf(data, data.systemUsed)) : []
  );
  const linkedIds = [...new Set(linkedOf.flat())];
  const linked = useQueries({
    queries: linkedIds.map((id) => trpc.recipes.get.queryOptions({ id })),
    combine: answers,
  });
  const readings = useQueries({
    queries: ids.map((id, index) => ({
      ...trpc.recipes.lineReadings.queryOptions({
        recipeIds: [...new Set([id, ...linkedOf[index]!])].sort((a, b) => a.localeCompare(b)),
      }),
      enabled: recipes[index]?.data !== undefined,
    })),
    combine: answers<LineReadings>,
  });

  const { isOverdue } = useOverdue(
    [...recipes, ...linked, ...readings].some((read) => read.isWaiting)
  );
  // Without an answer once it failed, while Offline, where it may hang, and once it is overdue.
  const isUnread = (read: (typeof recipes | typeof readings)[number] | undefined) =>
    !!read && read.data === undefined && (read.failed || isOffline || isOverdue);

  // A recipe edited meanwhile shows its new lines, wherever it is held.
  useRealtimeSubscription<PayloadOf<RecipesRealtime, "updated">>(trpc.recipes.onUpdated, {
    enabled: ids.length > 0,
    liveQueryKeys: ids.map((id) => trpc.recipes.get.queryKey({ id })),
    onEvent: ({ recipe }) => {
      queryClient.setQueryData(trpc.recipes.get.queryKey({ id: recipe.id }), (held) =>
        !held || olderThanHeld(recipe.version, held.version) ? held : recipe
      );
      void queryClient.invalidateQueries({ queryKey: trpc.recipes.lineReadings.pathKey() });
    },
  });

  const byId = new Map(
    ids.map((id, index): [string, RecipeFoods] => {
      const recipe = recipes[index]?.data;

      if (isUnread(recipes[index]) || (recipe && outOfView(recipe))) return [id, "unreadable"];
      const others = linkedOf[index]!.map((other) => linked[linkedIds.indexOf(other)]);
      const reading = readings[index];
      // A read without an answer leaves the lines as stored.
      const read = isUnread(reading) ? {} : reading?.data;

      if (!recipe || !read || others.some((other) => !other?.data && !isUnread(other))) {
        return [id, "loading"];
      }
      const lines = [
        ...linesOf(recipe, recipe.systemUsed),
        ...others.flatMap((other) => (other?.data ? linesOf(other.data, recipe.systemUsed) : [])),
      ].filter(isGroceryIngredient);

      const isPartial = isUnread(reading) || others.some(isUnread);

      return [
        id,
        { servings: recipe.servings, foods: foodsToBuy(linesAsRead(lines, read)), isPartial },
      ];
    })
  );

  return meals.map(({ recipeId, servings }) => {
    const found = recipeId ? byId.get(recipeId)! : "unreadable";

    return typeof found === "string"
      ? { state: found, foods: [] }
      : {
          state: "ready",
          foods: scaledToBuy(found.foods, found.servings, servings),
          isPartial: found.isPartial,
        };
  });
}
