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
  /** The food's entries as Remove found them, each at the version it was first changed at; null
   * while the food stays. */
  removal: EntryChange[] | null;
  groceriesChoice: boolean | null;
  /** The entries changed, each at the version it had when first changed here. */
  changes: ReadonlyMap<string, EntryChange>;
  /** The entry a run-out food is restocked with, added to what a housemate restocked meanwhile. */
  restock: PantryStock | null;
};

const CLEAN: Draft = {
  removal: null,
  groceriesChoice: null,
  changes: new Map(),
  restock: null,
};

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

/** One opening of a kept food's panel, mounted anew for the next: what happens to its `entries` (soonest first, `food` among them), to the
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
  const [draft, setDraft] = useState(CLEAN);
  // The draft last applied: saving it again, from a double press, does nothing.
  const appliedRef = useRef<Draft | null>(null);
  // The draft a one-step restock was made from: a second press before it renders adds none.
  const restockedFromRef = useRef<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);

  if (saved !== draft) {
    const left = withoutLost(draft, entries);

    if (left !== draft) setDraft(left);
  }
  const onList = lines.length > 0;
  /** The entry as the member has it now, saved or not. */
  const asEdited = (entry: PantryIngredientDto): PantryIngredientDto => ({
    ...entry,
    ...draft.changes.get(entry.id)?.edit,
  });
  const isUsed = (entryId: string) => draft.changes.get(entryId)?.used === true;
  /** What a draft saves. Once saved its restock is one of the entries, while the panel slides away. */
  const outcome = (d: Draft) => {
    const restock = saved === d && !food.runOut ? null : d.restock;
    const used = entries.filter((entry) => d.changes.get(entry.id)?.used === true);
    const last = lastUsedUp(used.map((entry) => ({ ...entry, ...d.changes.get(entry.id)?.edit })));
    const runsOut = !d.removal && !restock && last !== undefined && used.length === entries.length;
    const pantryChanged = d.removal !== null || d.changes.size > 0 || restock !== null;

    return { restock, last, runsOut, pantryChanged, inGroceries: d.groceriesChoice ?? onList };
  };
  const { restock, runsOut, pantryChanged, inGroceries } = outcome(draft);
  const dirty = pantryChanged || (groceriesKnown && inGroceries !== onList);

  /** What Save sends of the food. A removal names every entry it found: one more is refused. */
  const foodSave = (d: Draft, restocked: PantryStock | null): PantryFoodSaveInput =>
    d.removal
      ? { id: food.id, entries: d.removal, remove: true }
      : {
          id: food.id,
          entries: [...d.changes.values()],
          ...(restocked && {
            restock: {
              id: createClientId(),
              ...(food.ingredientId && { ingredientId: food.ingredientId }),
              ...restocked,
            },
          }),
        };

  const save = (d = draft) => {
    if (appliedRef.current === d) return;
    appliedRef.current = d;
    const done = outcome(d);

    // Refused before it was sent, the Save changes no groceries either.
    if (done.pantryChanged && !savePantryFood(foodSave(d, done.restock))) return;
    setDraft(d);
    setSaved(d);
    if (!groceriesKnown) return;
    if (!done.inGroceries) deleteGrocery(lines);
    // Put there as this Save leaves it: run out, with the amount its last entry had.
    if (done.inGroceries && !onList) {
      put({
        ...((done.runsOut && done.last) || food),
        runOut: done.runsOut || (food.runOut && !done.restock),
      });
    }
  };
  const withRestock = (d: Draft, stock: PantryStock | null): Draft => ({
    ...d,
    restock: stock && withStoredUnit(stock, units),
  });

  return {
    keep: !draft.removal,
    inGroceries,
    groceriesKnown,
    dirty,
    /** Saving would leave the food run out. */
    runsOut,
    /** What Save restocks the food with, null where nothing. */
    restock,
    setRestock: (stock: PantryStock | null) => setDraft((d) => withRestock(d, stock)),
    /** Restocks with `stock` and saves the rest of the draft with it, at once. */
    saveRestock: (stock: PantryStock) => {
      if (restockedFromRef.current === draft) return;
      restockedFromRef.current = draft;
      save(withRestock(draft, stock));
    },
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
    save: () => save(),
  };
}
