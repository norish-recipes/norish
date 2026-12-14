import { useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { entriesOfFood } from "@norish/shared/lib/pantry";

import { useSpellingRules } from "../config";

/** The food opened by its entry `openedId`, while any entry of that food is left; null once none is.
 * What took the entry's place is found as `groupPantryEntries` groups it. */
export function useOpenPantryFood(foods: readonly PantryFood[], openedId: string | null) {
  const rules = useSpellingRules();
  const [seen, setSeen] = useState<{ openedId: string; entry: PantryIngredientDto } | null>(null);
  const last = seen?.openedId === openedId ? seen.entry : null;
  const having = (id?: string | null) =>
    foods.find(({ entries }) => entries.some((entry) => entry.id === id));
  const left = foods.flatMap(({ entries }) => entries);
  const food =
    having(openedId) ?? having(last?.id) ?? having(last && entriesOfFood(left, last, rules)[0]?.id);

  if (openedId === null || !food) return null;
  // Its resolved entry says which food it is, whatever the names left then read like.
  const entry = food.entries.find(({ ingredientId }) => ingredientId) ?? food.entries[0]!;

  if (entry.id !== last?.id || entry.ingredientId !== last.ingredientId) {
    setSeen({ openedId, entry });
  }

  return food;
}
