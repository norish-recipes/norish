/** How both apps show _Add planned meals_: its meals with their foods, their times, and By groceries. */
import type { Slot } from "@norish/shared/contracts";
import { parseDateKey } from "@norish/shared/lib/helpers";

import type { FoodRow, MealLine } from "./meal-choice";
import type { MealGroceriesChoice, MealToBuy } from "./use-meal-groceries";
import { usePlatform } from "../platform";

type PlannedMeal = { id: string; date: string; slot: Slot; name: string; servings: number };

/** Each meal with what it has to buy, `foods` in the meals' order. */
export const mealsToBuy = (
  meals: readonly PlannedMeal[],
  foods: ReadonlyArray<Pick<MealToBuy, "state" | "foods">>
): MealToBuy[] => meals.map(({ id, servings }, index) => ({ id, servings, ...foods[index]! }));

/** The meals whose recipe can't be read. */
export const unreadableMeals = (meals: readonly MealToBuy[]): ReadonlySet<string> =>
  new Set(meals.flatMap(({ id, state }) => (state === "unreadable" ? [id] : [])));

/** Writes a meal's day and slot, "Today · Dinner" or "Mon, Dec 28 · Lunch"; or its day and what is
 * said `instead`. */
export function useMealTime(today: string, locale: string) {
  const { toast } = usePlatform();
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });

  return ({ date, slot }: Pick<PlannedMeal, "date" | "slot">, instead?: string) => {
    const shown =
      date === today ? toast.translate("calendar.mobile.today") : day.format(parseDateKey(date));

    return `${shown} · ${instead ?? toast.translate(`common.slots.${slot.toLowerCase() as Lowercase<Slot>}`)}`;
  };
}

/** A food of By groceries with the meals that use it. */
export type PlannedFood<Meal extends PlannedMeal> = FoodRow & {
  /** Each meal once: the first is named under the food, `moreMeals` ("+1") counts the others. */
  mealNames: string[];
  moreMeals: string | null;
  uses: Array<{ line: MealLine; meal: Meal }>;
};

/** By groceries: what to buy, then what is in the Pantry, each where it has a food. */
export function groceriesSections<Meal extends PlannedMeal>(
  choice: Pick<MealGroceriesChoice, "toBuy" | "inPantry">,
  meals: readonly Meal[]
) {
  const mealOf = new Map(meals.map((meal) => [meal.id, meal]));
  const withMeals = (food: FoodRow): PlannedFood<Meal> => ({
    ...food,
    mealNames: food.mealIds.flatMap((id) => mealOf.get(id)?.name ?? []),
    moreMeals: food.mealIds.length > 1 ? `+${food.mealIds.length - 1}` : null,
    uses: food.lines.flatMap((line) => {
      const meal = mealOf.get(line.mealId);

      return meal ? [{ line, meal }] : [];
    }),
  });

  return (["toBuy", "inPantry"] as const)
    .map((key) => ({ ...choice[key], key, foods: choice[key].foods.map(withMeals) }))
    .filter(({ foods }) => foods.length > 0);
}
