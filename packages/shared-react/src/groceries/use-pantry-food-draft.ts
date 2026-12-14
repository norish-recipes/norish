import { useRef, useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryEdit, PantryStock } from "@norish/shared/lib/pantry";

import { useLinesOnTheList } from "./use-groceries-query";
import { useDeleteGrocery } from "./use-grocery-edit";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

/** What the member changed for one food. Null `groceriesChoice` follows the list. */
type Draft = {
  foodKey: string;
  removeFromPantry: boolean;
  groceriesChoice: boolean | null;
  used: readonly string[];
  edits: Readonly<Record<string, PantryEntryEdit>>;
};

const cleanDraft = (foodKey: string): Draft => ({
  foodKey,
  removeFromPantry: false,
  groceriesChoice: null,
  used: [],
  edits: {},
});

/** One kept food's panel: what happens to its `entries` (soonest first, `food` among them), to the
 * food and to its groceries, all held until `save` applies it. */
export function usePantryFoodDraft(
  food: PantryIngredientDto,
  locale: string,
  entries: readonly PantryIngredientDto[] = [food]
) {
  const loaded = useLinesOnTheList(food);
  const groceriesKnown = loaded !== null;
  const lines = loaded ?? [];
  const { removePantryFood, markPantryIngredientUsedUp, editPantryIngredient } =
    usePantryMutations();
  const deleteGrocery = useDeleteGrocery();
  const { put } = usePutOnTheList(locale);
  const foodKey = food.ingredientId || food.id;
  const [draft, setDraft] = useState<Draft>(() => cleanDraft(foodKey));
  // The draft last applied: saving it again, from a double press, does nothing.
  const appliedRef = useRef<Draft | null>(null);

  // A draft belongs to one food: showing another drops it.
  if (draft.foodKey !== foodKey) setDraft(cleanDraft(foodKey));
  const onList = lines.length > 0;
  const inGroceries = draft.groceriesChoice ?? onList;
  const used = entries.filter((entry) => draft.used.includes(entry.id));
  const edits = entries.flatMap((entry) => {
    const edit = draft.used.includes(entry.id) ? undefined : draft.edits[entry.id];

    return edit ? [{ id: entry.id, edit }] : [];
  });
  const dirty =
    draft.removeFromPantry ||
    used.length > 0 ||
    edits.length > 0 ||
    (groceriesKnown && inGroceries !== onList);

  const save = () => {
    if (appliedRef.current === draft) return;
    appliedRef.current = draft;
    if (draft.removeFromPantry) removePantryFood(food.id);
    else {
      // Used first, so an edit never folds into an entry that is about to go.
      for (const entry of used) markPantryIngredientUsedUp(entry.id);
      for (const { id, edit } of edits) editPantryIngredient(id, edit);
    }
    if (!groceriesKnown) return;
    if (!inGroceries) deleteGrocery(lines);
    if (inGroceries && !onList) put(food);
  };

  return {
    keep: !draft.removeFromPantry,
    inGroceries,
    groceriesKnown,
    dirty,
    /** Saving would leave the food run out. */
    runsOut:
      !draft.removeFromPantry &&
      used.length > 0 &&
      entries.every((entry) => draft.used.includes(entry.id)),
    isUsed: (entryId: string) => draft.used.includes(entryId),
    setUsed: (entryId: string, value: boolean) =>
      setDraft((d) => ({
        ...d,
        used: value ? [...d.used, entryId] : d.used.filter((id) => id !== entryId),
      })),
    /** The entry as the member has it now, saved or not. */
    asEdited: (entry: PantryIngredientDto): PantryIngredientDto => ({
      ...entry,
      ...draft.edits[entry.id],
    }),
    /** Holds what differs from the entry; nothing differing is no edit. */
    setEdit: (entry: PantryIngredientDto, stock: PantryStock) => {
      const edit: PantryEntryEdit = {
        ...(stock.amount !== entry.amount && { amount: stock.amount }),
        ...(stock.unit !== entry.unit && { unit: stock.unit }),
        ...(stock.expiryDate !== entry.expiryDate && { expiryDate: stock.expiryDate }),
      };

      setDraft((d) => {
        const edits = { ...d.edits, [entry.id]: edit };

        if (Object.keys(edit).length === 0) delete edits[entry.id];

        return { ...d, edits };
      });
    },
    setKeep: (keep: boolean) => setDraft((d) => ({ ...d, removeFromPantry: !keep })),
    // Choosing what the list already shows is no choice, so a later change to the list shows.
    setInGroceries: (value: boolean) => {
      if (!groceriesKnown) return;
      setDraft((d) => ({ ...d, groceriesChoice: value === onList ? null : value }));
    },
    save,
  };
}
