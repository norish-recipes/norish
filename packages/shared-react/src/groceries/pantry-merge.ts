import type { QueryClient } from "@tanstack/react-query";
import { replaceEqualDeep } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type {
  PantryAddPlan,
  PantryEditPlan,
  PantryEntryEdit,
  PantryUseUpPlan,
} from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import {
  foldPantryAdd,
  foldPantryEdit,
  foldPantryUseUp,
  isEntryOfFood,
} from "@norish/shared/lib/pantry";

import type { PantryData } from "./types";
import { olderThanHeld } from "../offline/version-order";

/** Entry ids gone from a Pantry: true once the server said so, false where only a write here did. */
type GoneEntries = Map<string, boolean>;

/** Per cache. A removal carries no version and arrives on a subscription of its own, so without
 * these an add or update landing after it would bring the entry back. */
const goneEntries = new WeakMap<QueryClient, GoneEntries>();

export function goneEntriesOf(queryClient: QueryClient): GoneEntries {
  const gone = goneEntries.get(queryClient) ?? new Map<string, boolean>();

  goneEntries.set(queryClient, gone);

  return gone;
}

/**
 * The one merge of an entry the server sent, added or updated, into what a screen holds: held at a
 * newer version it stays, gone it stays gone, else the sent one is shown. Twice changes nothing.
 */
export function mergePantryEntry(
  prev: PantryData,
  item: PantryIngredientDto,
  gone: ReadonlyMap<string, boolean> = new Map()
): PantryData {
  if (!prev.some((held) => held.id === item.id)) return gone.has(item.id) ? prev : [...prev, item];

  return replaceEqualDeep(
    prev,
    prev.map((held) =>
      held.id === item.id && !olderThanHeld(item.version, held.version) ? item : held
    )
  );
}

/** The one merge of a removal: the item with that id is gone, and gone stays gone. */
export function mergePantryRemoved(prev: PantryData, itemId: string): PantryData {
  const without = prev.filter((held) => held.id !== itemId);

  return without.length === prev.length ? prev : without;
}

/** An add still waiting for its echo: its member is not known until the server announces the row. */
export function isUnsyncedPantryItem(item: PantryIngredientDto): boolean {
  return item.userId === "";
}

/** The Pantry as an optimistic write leaves it, and the entry it ends up in: null where none. */
export interface PantryWritten {
  rows: PantryData;
  entryId: string | null;
}

/** A food's entries. One the server has not resolved yet is matched on its name, like any text. */
export function entriesOfFood(
  rows: PantryData,
  food: Pick<PantryIngredientDto, "id" | "ingredientId" | "name">,
  rules: SpellingRules
): PantryData {
  const ids = food.ingredientId ? [food.ingredientId] : [];

  return rows.filter(
    (row) => row.id === food.id || isEntryOfFood(row, { ids, text: food.name }, rules)
  );
}

/** The Pantry as the folding rule's plan for a write to `entry` leaves it. */
function applyPlan(
  prev: PantryData,
  entry: PantryIngredientDto,
  plan: PantryAddPlan | PantryEditPlan | PantryUseUpPlan
): PantryWritten {
  switch (plan.action) {
    case "insert":
      return { rows: [...prev, { ...entry, ...plan.fields }], entryId: plan.entryId };
    case "delete":
      return { rows: mergePantryRemoved(prev, plan.entryId), entryId: null };
    case "update":
    case "runOut": {
      const folded =
        "deleteIds" in plan ? plan.deleteIds : "removeId" in plan ? [plan.removeId] : [];

      return {
        // The version goes up as the server's does, so a follow-up write sends the one this leaves.
        rows: prev
          .filter((row) => !folded.includes(row.id))
          .map((row) =>
            row.id === plan.entryId ? { ...row, ...plan.fields, version: row.version + 1 } : row
          ),
        entryId: plan.entryId,
      };
    }
    case "noop":
    case "notFound":
      return { rows: prev, entryId: "entryId" in plan ? plan.entryId : entry.id };
  }
}

/** Adds an entry as the server will, by its folding rule. */
export function addPantryEntry(
  prev: PantryData,
  entry: PantryIngredientDto,
  today: string,
  rules: SpellingRules
): PantryWritten {
  return applyPlan(prev, entry, foldPantryAdd(entriesOfFood(prev, entry, rules), entry, today));
}

/** Edits an entry as the server will, folding it into one it then matches. */
export function editPantryEntry(
  prev: PantryData,
  entry: PantryIngredientDto,
  edit: PantryEntryEdit,
  rules: SpellingRules
): PantryWritten {
  return applyPlan(prev, entry, foldPantryEdit(entriesOfFood(prev, entry, rules), entry.id, edit));
}

/** Uses up an entry as the server will: gone, or run out where it was its food's last. */
export function pantryEntryUsedUp(
  prev: PantryData,
  entry: PantryIngredientDto,
  rules: SpellingRules
): PantryWritten {
  return applyPlan(prev, entry, foldPantryUseUp(entriesOfFood(prev, entry, rules), entry.id));
}

/**
 * `held` with one write's changes taken back, entry by entry, so the writes Queued before it and
 * what the server sent since stay. Not `whole` where an entry it changed has changed again.
 */
export function takeBackPantryWrite(
  held: PantryData,
  write: { before: PantryData; after: PantryData },
  gone: ReadonlyMap<string, boolean>
): { rows: PantryData; whole: boolean } {
  const byId = (rows: PantryData) => new Map(rows.map((row) => [row.id, row]));
  const [was, wrote, now] = [byId(write.before), byId(write.after), byId(held)];
  let whole = true;
  // In the order from before the write: the folding rule takes a food's first entry.
  const rows = [...new Set([...was.keys(), ...now.keys()])].flatMap((id) => {
    const row = now.get(id);

    if (was.get(id) === wrote.get(id)) return row ?? [];
    if (row !== wrote.get(id) || gone.get(id)) {
      whole = false;

      return row ?? [];
    }

    return was.get(id) ?? [];
  });

  return { rows, whole };
}
