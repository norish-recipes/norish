import { useRef, useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryEdit, PantryStock } from "@norish/shared/lib/pantry";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { pantryEditSteps, pantryEntryEdit, withStoredUnit } from "@norish/shared/lib/pantry";

import { useUnitsQuery } from "../config";
import { useLinesOnTheList } from "./use-groceries-query";
import { useDeleteGrocery } from "./use-grocery-edit";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

/** What the member changed for one food. Null `groceriesChoice` follows the list. */
type Draft = {
  foodKey: string;
  removeFromPantry: boolean;
  groceriesChoice: boolean | null;
  /** Each entry's version when first changed here: one changed elsewhere since is refused. */
  seen: Readonly<Record<string, number>>;
  used: Readonly<Record<string, true>>;
  edits: Readonly<Record<string, PantryEntryEdit>>;
  /** The entry a run-out food is restocked with. */
  restock: PantryStock | null;
};

const cleanDraft = (foodKey: string): Draft => ({
  foodKey,
  removeFromPantry: false,
  groceriesChoice: null,
  seen: {},
  used: {},
  edits: {},
  restock: null,
});

/** The draft with an entry's version held, as it was the first time that entry was changed. */
function seeing(draft: Draft, { id, version }: PantryIngredientDto): Draft {
  return { ...draft, seen: { [id]: version, ...draft.seen } };
}

function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  const { [key]: _, ...rest } = record;

  return rest;
}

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
  const { units } = useUnitsQuery();
  const {
    addPantryIngredient,
    removePantryFood,
    markPantryIngredientUsedUp,
    editPantryIngredient,
  } = usePantryMutations();
  const deleteGrocery = useDeleteGrocery();
  const { put } = usePutOnTheList(locale);
  const foodKey = food.ingredientId || food.id;
  const [draft, setDraft] = useState<Draft>(() => cleanDraft(foodKey));
  // The draft last applied: saving it again, from a double press, does nothing.
  const appliedRef = useRef<Draft | null>(null);

  // A draft belongs to one food: showing another drops it. One added offline is known by its entry
  // until it syncs, and stays the same food then.
  if (draft.foodKey !== foodKey) {
    const synced = entries.some((entry) => entry.id === draft.foodKey);

    setDraft(synced ? { ...draft, foodKey } : cleanDraft(foodKey));
  }
  const onList = lines.length > 0;
  const inGroceries = draft.groceriesChoice ?? onList;
  const used = entries.filter((entry) => draft.used[entry.id]);
  const edits = entries.flatMap((entry) => {
    const edit = draft.used[entry.id] ? undefined : draft.edits[entry.id];

    return edit ? [{ entry, edit }] : [];
  });
  // A housemate restocking the food meanwhile leaves nothing to restock.
  const restock = food.runOut ? draft.restock : null;
  const runsOut = !draft.removeFromPantry && used.length > 0 && used.length === entries.length;
  const dirty =
    draft.removeFromPantry ||
    used.length > 0 ||
    edits.length > 0 ||
    restock !== null ||
    (groceriesKnown && inGroceries !== onList);

  const saveEntries = () => {
    // Used first, so an edit never folds into an entry that is about to go.
    for (const entry of used) markPantryIngredientUsedUp(entry.id, draft.seen[entry.id]);
    const stale = edits.filter(({ entry }) => entry.version !== draft.seen[entry.id]);
    const current = edits.filter((one) => !stale.includes(one));

    for (const { entry, edit } of stale) editPantryIngredient(entry.id, edit, draft.seen[entry.id]);
    pantryEditSteps(current, entries).forEach(({ entry, edit }, index, steps) => {
      // An entry that stepped aside first is a version further on.
      const before = steps.slice(0, index).filter((step) => step.entry === entry).length;

      editPantryIngredient(entry.id, edit, entry.version + before);
    });
    if (restock) {
      // Not resolved yet, as one added offline, it has only its name to be added by.
      void addPantryIngredient(
        food.ingredientId ? food : food.name,
        ingredientDisplayName(food, locale),
        restock
      );
    }
  };

  const save = () => {
    if (appliedRef.current === draft) return;
    appliedRef.current = draft;
    if (draft.removeFromPantry) removePantryFood(food.id);
    else saveEntries();
    if (!groceriesKnown) return;
    if (!inGroceries) deleteGrocery(lines);
    // Put there as this Save leaves it: run out, with the amount its last entry had.
    if (inGroceries && !onList) {
      put({ ...(runsOut ? used.at(-1)! : food), runOut: runsOut || (food.runOut && !restock) });
    }
  };

  return {
    keep: !draft.removeFromPantry,
    inGroceries,
    groceriesKnown,
    dirty,
    /** Saving would leave the food run out. */
    runsOut,
    /** What Save restocks a run-out food with, null where nothing. */
    restock,
    setRestock: (stock: PantryStock | null) => setDraft((d) => ({ ...d, restock: stock })),
    isUsed: (entryId: string) => draft.used[entryId] !== undefined,
    setUsed: (entry: PantryIngredientDto, value: boolean) =>
      setDraft((d) => ({
        ...seeing(d, entry),
        used: value ? { ...d.used, [entry.id]: true } : without(d.used, entry.id),
      })),
    /** The entry as the member has it now, saved or not. */
    asEdited: (entry: PantryIngredientDto): PantryIngredientDto => ({
      ...entry,
      ...draft.edits[entry.id],
    }),
    /** Holds what differs from the entry as the member saw it; nothing differing is no edit. */
    setEdit: (entry: PantryIngredientDto, stock: PantryStock) => {
      const edit = pantryEntryEdit(entry, withStoredUnit(stock, units));

      setDraft((d) => ({
        ...seeing(d, entry),
        edits: edit ? { ...d.edits, [entry.id]: edit } : without(d.edits, entry.id),
      }));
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
