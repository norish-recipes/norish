import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { pantryFoods, searchPantry } from "@norish/shared/lib/pantry";

import { useSpellingRules } from "../config";
import { useOnTheList } from "./use-groceries-query";

/** The foods any of these entries is of, each with all of its entries. */
export function foodsOfEntries(
  foods: readonly PantryFood[],
  entries: readonly PantryIngredientDto[]
): PantryFood[] {
  const wanted = new Set(entries);

  return foods.filter((food) => food.entries.some((entry) => wanted.has(entry)));
}

/** The Pantry's foods, those `search` finds by any of their entries (all for an empty one), and
 * whether a food is on the list. */
export function usePantryFoods(
  items: readonly PantryIngredientDto[],
  search: string,
  locale: string
) {
  const rules = useSpellingRules();
  const onTheList = new Set(useOnTheList(items));
  const foods = pantryFoods(items, locale, rules);

  return {
    foods,
    found: foodsOfEntries(foods, searchPantry(items, search, locale, rules)),
    isOnTheList: (food: PantryFood) => food.entries.some((entry) => onTheList.has(entry.id)),
  };
}
