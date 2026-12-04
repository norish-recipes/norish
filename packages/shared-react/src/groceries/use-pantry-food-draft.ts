import { useRef, useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";

import { useLinesOnTheList } from "./use-groceries-query";
import { useDeleteGrocery } from "./use-grocery-edit";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

/** What the member changed for one food. Null `groceriesChoice` follows the list. */
type Draft = { foodId: string; removeFromPantry: boolean; groceriesChoice: boolean | null };

const cleanDraft = (foodId: string): Draft => ({
  foodId,
  removeFromPantry: false,
  groceriesChoice: null,
});

/** One kept food's panel: what stays in the Pantry and in groceries, held until `save` applies it. */
export function usePantryFoodDraft(food: PantryIngredientDto, locale: string) {
  const loaded = useLinesOnTheList(food);
  const groceriesKnown = loaded !== null;
  const lines = loaded ?? [];
  const { removePantryIngredient } = usePantryMutations();
  const deleteGrocery = useDeleteGrocery();
  const { put } = usePutOnTheList(locale);
  const [draft, setDraft] = useState<Draft>(() => cleanDraft(food.id));
  // The draft last applied: saving it again, from a double press, does nothing.
  const applied = useRef<Draft | null>(null);

  // A draft belongs to one food: showing another drops it.
  if (draft.foodId !== food.id) setDraft(cleanDraft(food.id));
  const onList = lines.length > 0;
  const inGroceries = draft.groceriesChoice ?? onList;
  const dirty = draft.removeFromPantry || (groceriesKnown && inGroceries !== onList);

  const save = () => {
    if (applied.current === draft) return;
    applied.current = draft;
    if (draft.removeFromPantry) removePantryIngredient(food.id);
    if (!groceriesKnown) return;
    if (!inGroceries) deleteGrocery(lines);
    if (inGroceries && !onList) put(food);
  };

  return {
    keep: !draft.removeFromPantry,
    inGroceries,
    groceriesKnown,
    dirty,
    setKeep: (keep: boolean) => setDraft((d) => ({ ...d, removeFromPantry: !keep })),
    // Choosing what the list already shows is no choice, so a later change to the list shows.
    setInGroceries: (value: boolean) => {
      if (!groceriesKnown) return;
      setDraft((d) => ({ ...d, groceriesChoice: value === onList ? null : value }));
    },
    save,
  };
}
