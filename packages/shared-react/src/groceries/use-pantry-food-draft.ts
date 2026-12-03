import { useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { groceriesOnTheList } from "@norish/shared/lib/pantry";

import { useSpellingRules } from "../config";
import { useGroceriesMutations } from "./use-groceries-mutations";
import { useGroceriesQuery } from "./use-groceries-query";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

/** One kept food's panel: what stays in the Pantry and in groceries, held until `save` applies it. */
export function usePantryFoodDraft(food: PantryIngredientDto, locale: string) {
  const { groceries } = useGroceriesQuery();
  const rules = useSpellingRules();
  const { removePantryIngredient } = usePantryMutations();
  const { deleteGroceries } = useGroceriesMutations();
  const { put } = usePutOnTheList(locale);
  const [removed, setRemoved] = useState(false);
  // Null follows the list, so a housemate's change shows until the member picks.
  const [picked, setPicked] = useState<boolean | null>(null);

  const lines = groceriesOnTheList(groceries, food, rules);
  const inGroceries = picked ?? lines.length > 0;
  const dirty = removed || inGroceries !== lines.length > 0;

  const save = () => {
    if (removed) removePantryIngredient(food.id);
    if (!inGroceries && lines.length > 0) deleteGroceries(lines.map((line) => line.id));
    if (inGroceries && lines.length === 0) put(food);
  };

  return {
    keep: !removed,
    inGroceries,
    dirty,
    setKeep: (keep: boolean) => setRemoved(!keep),
    setInGroceries: setPicked,
    save,
  };
}
