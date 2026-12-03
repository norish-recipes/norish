import { useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";

import { useLinesOnTheList } from "./use-groceries-query";
import { useDeleteGrocery } from "./use-grocery-edit";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

/** What the member changed for one food. Null `groceriesChoice` follows the list. */
type Draft = { foodId: string; removeFromPantry: boolean; groceriesChoice: boolean | null };

/** One kept food's panel: what stays in the Pantry and in groceries, held until `save` applies it. */
export function usePantryFoodDraft(food: PantryIngredientDto, locale: string) {
  const lines = useLinesOnTheList(food);
  const { removePantryIngredient } = usePantryMutations();
  const deleteGrocery = useDeleteGrocery();
  const { put } = usePutOnTheList(locale);
  const [stored, setStored] = useState<Draft | null>(null);

  // A draft belongs to one food: another food starts clean.
  const draft: Draft =
    stored?.foodId === food.id
      ? stored
      : { foodId: food.id, removeFromPantry: false, groceriesChoice: null };
  const onList = lines.length > 0;
  const inGroceries = draft.groceriesChoice ?? onList;
  const dirty = draft.removeFromPantry || inGroceries !== onList;

  const save = () => {
    if (draft.removeFromPantry) removePantryIngredient(food.id);
    if (!inGroceries) lines.forEach((line) => deleteGrocery(line.grocery, line.recurring));
    if (inGroceries && !onList) put(food);
  };

  return {
    keep: !draft.removeFromPantry,
    inGroceries,
    dirty,
    setKeep: (keep: boolean) => setStored({ ...draft, removeFromPantry: !keep }),
    // Choosing what the list already shows is no choice, so a later change to the list shows.
    setInGroceries: (value: boolean) =>
      setStored({ ...draft, groceriesChoice: value === onList ? null : value }),
    save,
  };
}
