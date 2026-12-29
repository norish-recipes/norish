import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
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
import { useOverdueReads } from "../offline/react/use-overdue";
import { olderThanHeld } from "../offline/version-order";
import { useRights } from "../reader/use-permissions";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { isNotFoundError } from "../trpc/not-found";
import { selectIngredientsForSystem } from "./use-recipe-ingredients";
import { scaledToBuy } from "./use-servings-scaler";

/** A meal's foods to buy at its servings; none while they are read, or where its recipe can't be. */
export type MealFoods = {
  state: "ready" | "loading" | "unreadable";
  foods: Array<ScaledIngredient<FoodToBuy<GroceryIngredient>>>;
};

/** What a recipe has to buy at its own servings, or why it has none. */
type RecipeFoods =
  "unreadable" | "loading" | { servings: number; foods: Array<FoodToBuy<GroceryIngredient>> };

/** Each read's answer; `failed` with none held, `isGone` where that is the answer. A paused read is
 * still waited for. */
const answers = <T>(reads: UseQueryResult<T, unknown>[]) =>
  reads.map(({ data, isError, error }) => ({
    data,
    failed: data === undefined && isError,
    isGone: data === undefined && isNotFoundError(error),
  }));

const linesOf = (recipe: FullRecipeDTO, system: string | null) =>
  selectIngredientsForSystem(
    recipe.recipeIngredients as SystemScopedIngredientDto[],
    system,
    recipe.systemUsed
  ) as GroceryIngredient[];

/** A read done without. */
type Unanswered = { data: undefined; failed: true; isGone: boolean };
/** How a recipe's lines read, beside the recipe's own id. */
const readingKey = (recipeId: string) => `${recipeId}/readings`;

/** The foods to buy for each of these meals, read and joined as `useRecipeFoodsToBuy` does for one.
 * Once the panel `wasReady`, a read done without stays so for as long as this is mounted: what is
 * chosen from what is shown must not change under the member. */
export function useMealFoods(
  meals: ReadonlyArray<{ recipeId: string | null; servings: number }>,
  wasReady: boolean
): MealFoods[] {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { outOfView } = useRights();
  const { isOffline } = useConnectivity();
  const [doneWithout, setDoneWithout] = useState<ReadonlyMap<string, Unanswered>>(() => new Map());
  const adopted = <T extends object>(reads: T[], keys: string[]) =>
    reads.map((read, index) => doneWithout.get(keys[index]!) ?? read);
  const ids = [...new Set(meals.flatMap((meal) => meal.recipeId ?? []))];
  const readingKeys = ids.map(readingKey);
  const recipeReads = useQueries({
    queries: ids.map((id) => trpc.recipes.get.queryOptions({ id })),
    combine: answers,
  });
  const recipes = adopted(recipeReads, ids);
  const linkedOf = recipes.map(({ data }) =>
    data ? extractLinkedRecipeIds(linesOf(data, data.systemUsed)) : []
  );
  const linkedIds = [...new Set(linkedOf.flat())];
  const linkedReads = useQueries({
    queries: linkedIds.map((id) => trpc.recipes.get.queryOptions({ id })),
    combine: answers,
  });
  const linked = adopted(linkedReads, linkedIds);
  const readingReads = useQueries({
    queries: ids.map((id, index) => ({
      ...trpc.recipes.lineReadings.queryOptions({
        recipeIds: [...new Set([id, ...linkedOf[index]!])].sort((a, b) => a.localeCompare(b)),
      }),
      enabled: recipes[index]?.data !== undefined,
    })),
    combine: answers<LineReadings>,
  });
  const readings = adopted(readingReads, readingKeys);

  const unanswered = [
    ...recipes.map((read, index) => ({ read, key: ids[index]! })),
    ...linked.map((read, index) => ({ read, key: linkedIds[index]! })),
    // Asked for only once the recipe is held.
    ...readings.flatMap((read, index) =>
      recipes[index]!.data ? [{ read, key: readingKeys[index]! }] : []
    ),
  ].filter(({ read, key }) => read.data === undefined && !doneWithout.has(key));
  const doWithout = (reads: typeof unanswered) =>
    setDoneWithout(
      (prev) =>
        new Map([
          ...prev,
          ...reads.map(({ read, key }): [string, Unanswered] => [
            key,
            { data: undefined, failed: true, isGone: read.isGone },
          ]),
        ])
    );
  // Offline, a read may hang.
  const isUnread = (read: (typeof recipes | typeof readings)[number]) =>
    read.data === undefined && (read.failed || isOffline);
  const unread = unanswered.filter(({ read }) => isUnread(read));

  const late = [
    ...recipeReads.map(({ data }, index) => ({ data, key: ids[index]! })),
    ...linkedReads.map(({ data }, index) => ({ data, key: linkedIds[index]! })),
    ...readingReads.map(({ data }, index) => ({ data, key: readingKeys[index]! })),
  ].flatMap(({ data, key }) => (data !== undefined && doneWithout.has(key) ? key : []));

  if (unread.length > 0) doWithout(unread);
  // Nothing was chosen yet, so a late answer still counts.
  if (!wasReady && late.length > 0) {
    setDoneWithout((prev) => new Map([...prev].filter(([key]) => !late.includes(key))));
  }
  useOverdueReads(
    unanswered.map(({ key }) => key),
    (key) => doWithout(unanswered.filter((one) => one.key === key))
  );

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

      if (isUnread(recipes[index]!) || (recipe && outOfView(recipe))) return [id, "unreadable"];
      const others = linkedOf[index]!.map((other) => linked[linkedIds.indexOf(other)]!);

      // A part of it can't be read. A linked recipe that is gone has nothing to buy.
      if (others.some((other) => isUnread(other) && !other.isGone)) return [id, "unreadable"];
      const reading = readings[index]!;
      // A read without an answer leaves the lines as stored.
      const read = isUnread(reading) ? {} : reading.data;

      if (!recipe || !read || others.some((other) => !other.data && !other.isGone)) {
        return [id, "loading"];
      }
      const lines = [
        ...linesOf(recipe, recipe.systemUsed),
        ...others.flatMap((other) => (other.data ? linesOf(other.data, recipe.systemUsed) : [])),
      ].filter(isGroceryIngredient);

      return [id, { servings: recipe.servings, foods: foodsToBuy(linesAsRead(lines, read)) }];
    })
  );

  return meals.map(({ recipeId, servings }) => {
    const found = recipeId ? byId.get(recipeId)! : "unreadable";

    return typeof found === "string"
      ? { state: found, foods: [] }
      : { state: "ready", foods: scaledToBuy(found.foods, found.servings, servings) };
  });
}
