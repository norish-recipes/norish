import { useRef, useState } from "react";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import { lastUsedUp, pantryEntryEdit, withStoredUnit } from "@norish/shared/lib/pantry";

import { useUnitsQuery } from "../config";
import { useLinesOnTheList } from "./use-groceries-query";
import { useDeleteGrocery } from "./use-grocery-edit";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePutOnTheList } from "./use-put-on-the-list";

type EntryChange = PantryFoodSaveInput["entries"][number];

/** What the member changed for one food. Null `groceriesChoice` follows the list. */
type Draft = {
  foodKey: string;
  /** The food's entries as Remove found them, each at the version it was first changed at; null
   * while the food stays. */
  removal: EntryChange[] | null;
  groceriesChoice: boolean | null;
  /** The entries changed, each at the version it had when first changed here. */
  changes: ReadonlyMap<string, EntryChange>;
  /** The entry a run-out food is restocked with, added to what a housemate restocked meanwhile. */
  restock: PantryStock | null;
};

const cleanDraft = (foodKey: string): Draft => ({
  foodKey,
  removal: null,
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

/** The draft without changes of an entry that ran out or is gone, which nothing on screen shows. */
function withoutLost(draft: Draft, entries: readonly PantryIngredientDto[]): Draft {
  const atHome = entries.filter((entry) => !entry.runOut).map((entry) => entry.id);
  const changes = [...draft.changes].filter(([id]) => atHome.includes(id));

  return changes.length === draft.changes.size ? draft : { ...draft, changes: new Map(changes) };
}

/** The draft with the food kept or taken out. Pressing Remove again keeps what it first found. */
function withKept(draft: Draft, keep: boolean, entries: readonly PantryIngredientDto[]): Draft {
  const seen = () =>
    entries.map(({ id, version }) => ({
      id,
      version: draft.changes.get(id)?.version ?? version,
    }));

  return { ...draft, removal: keep ? null : (draft.removal ?? seen()) };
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
  const [saved, setSaved] = useState<Draft | null>(null);

  // A draft belongs to one food: showing another drops it. One added offline is known by its entry
  // until it syncs, and stays the same food then.
  if (draft.foodKey !== foodKey) {
    const synced = entries.some((entry) => entry.id === draft.foodKey);

    setDraft(synced ? { ...draft, foodKey } : cleanDraft(foodKey));
  } else if (saved !== draft) {
    const left = withoutLost(draft, entries);

    if (left !== draft) setDraft(left);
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
  // Once saved it is one of the entries, while the panel still slides away.
  const restock = saved === draft && !food.runOut ? null : draft.restock;
  const last = lastUsedUp(used.map(asEdited));
  const runsOut =
    !draft.removal && !restock && last !== undefined && used.length === entries.length;
  const pantryChanged = draft.removal !== null || draft.changes.size > 0 || restock !== null;
  const dirty = pantryChanged || (groceriesKnown && inGroceries !== onList);

  /** What Save sends of the food. A removal names every entry it found: one more is refused. */
  const foodSave = (): PantryFoodSaveInput =>
    draft.removal
      ? { id: food.id, entries: draft.removal, remove: true }
      : {
          id: food.id,
          entries: [...draft.changes.values()],
          ...(restock && {
            restock: {
              id: createClientId(),
              ...(food.ingredientId && { ingredientId: food.ingredientId }),
              ...restock,
            },
          }),
        };

  const save = () => {
    if (appliedRef.current === draft) return;
    appliedRef.current = draft;
    // Refused before it was sent, the Save changes no groceries either.
    if (pantryChanged && !savePantryFood(foodSave())) return;
    setSaved(draft);
    if (!groceriesKnown) return;
    if (!inGroceries) deleteGrocery(lines);
    // Put there as this Save leaves it: run out, with the amount its last entry had.
    if (inGroceries && !onList) {
      put({
        ...(runsOut ? last : food),
        runOut: runsOut || (food.runOut && !restock),
      });
    }
  };

  return {
    keep: !draft.removal,
    inGroceries,
    groceriesKnown,
    dirty,
    /** Saving would leave the food run out. */
    runsOut,
    /** What Save restocks the food with, null where nothing. */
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
    setKeep: (keep: boolean) => setDraft((d) => withKept(d, keep, entries)),
    // Choosing what the list already shows is no choice, so a later change to the list shows.
    setInGroceries: (value: boolean) => {
      if (!groceriesKnown) return;
      setDraft((d) => ({ ...d, groceriesChoice: value === onList ? null : value }));
    },
    save,
  };
}
