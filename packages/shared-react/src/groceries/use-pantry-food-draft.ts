import { useRef, useState } from "react";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import { pantryEntryEdit, withStoredUnit } from "@norish/shared/lib/pantry";

import { useUnitsQuery } from "../config";
import { isUnsyncedPantryItem } from "./pantry-merge";
import { useLinesOnTheList } from "./use-groceries-query";
import { useDeleteGrocery } from "./use-grocery-edit";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

type EntryChange = PantryFoodSaveInput["entries"][number];

/** What the member changed for one food. Null `groceriesChoice` follows the list. */
type Draft = {
  foodKey: string;
  removeFromPantry: boolean;
  groceriesChoice: boolean | null;
  /** The entries changed, each at the version it had when first changed here. */
  changes: ReadonlyMap<string, EntryChange>;
  /** The entry a run-out food is restocked with. */
  restock: PantryStock | null;
};

const cleanDraft = (foodKey: string): Draft => ({
  foodKey,
  removeFromPantry: false,
  groceriesChoice: null,
  changes: new Map(),
  restock: null,
});

/** The draft with more changed of an entry; one changed back is no longer in it. */
function withChange(
  draft: Draft,
  { id, version }: PantryIngredientDto,
  more: Pick<EntryChange, "edit" | "used">
): Draft {
  const changes = new Map(draft.changes);
  const change = { ...(changes.get(id) ?? { id, version }), ...more };

  if (change.edit || change.used) changes.set(id, change);
  else changes.delete(id);

  return { ...draft, changes };
}

/** One kept food's panel: what happens to its `entries` (soonest first, `food` among them), to the
 * food and to its groceries, all held until `save` applies it. */
export function usePantryFoodDraft(
  food: PantryIngredientDto,
  locale: string,
  entries: readonly PantryIngredientDto[]
) {
  const loaded = useLinesOnTheList(food);
  const groceriesKnown = loaded !== null;
  const lines = loaded ?? [];
  const { units } = useUnitsQuery();
  const { savePantryFood } = usePantryMutations();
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
  /** The entry as the member has it now, saved or not. */
  const asEdited = (entry: PantryIngredientDto): PantryIngredientDto => ({
    ...entry,
    ...draft.changes.get(entry.id)?.edit,
  });
  const isUsed = (entryId: string) => draft.changes.get(entryId)?.used === true;
  const used = entries.filter((entry) => isUsed(entry.id));
  // A housemate restocking the food meanwhile leaves nothing to restock.
  const restock = food.runOut ? draft.restock : null;
  const runsOut = !draft.removeFromPantry && used.length > 0 && used.length === entries.length;
  const pantryChanged = draft.removeFromPantry || draft.changes.size > 0 || restock !== null;
  const dirty = pantryChanged || (groceriesKnown && inGroceries !== onList);

  /** What Save sends of the food. A removal names every entry shown: one more there is refused. */
  const foodSave = (): PantryFoodSaveInput =>
    draft.removeFromPantry
      ? {
          id: food.id,
          entries: entries.map(({ id, version }) => ({
            id,
            version: draft.changes.get(id)?.version ?? version,
          })),
          remove: true,
          tentative: entries.some(isUnsyncedPantryItem),
        }
      : {
          id: food.id,
          entries: [...draft.changes.values()],
          ...(restock && { restock: { id: createClientId(), ...restock } }),
        };

  const save = () => {
    if (appliedRef.current === draft) return;
    appliedRef.current = draft;
    if (pantryChanged) savePantryFood(foodSave());
    if (!groceriesKnown) return;
    if (!inGroceries) deleteGrocery(lines);
    // Put there as this Save leaves it: run out, with the amount its last entry had.
    if (inGroceries && !onList) {
      put({
        ...(runsOut ? asEdited(used.at(-1)!) : food),
        runOut: runsOut || (food.runOut && !restock),
      });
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
    setRestock: (stock: PantryStock | null) =>
      setDraft((d) => ({ ...d, restock: stock && withStoredUnit(stock, units) })),
    isUsed,
    setUsed: (entry: PantryIngredientDto, value: boolean) =>
      setDraft((d) => withChange(d, entry, { used: value })),
    asEdited,
    /** Holds what differs from the entry as the member saw it; nothing differing is no edit. */
    setEdit: (entry: PantryIngredientDto, stock: PantryStock) => {
      const edit = pantryEntryEdit(entry, withStoredUnit(stock, units)) ?? undefined;

      setDraft((d) => withChange(d, entry, { edit }));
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
