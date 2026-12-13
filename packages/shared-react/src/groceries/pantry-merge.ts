import { replaceEqualDeep } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryEdit, PantryEntryFields } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import {
  foldPantryAdd,
  foldPantryEdit,
  foldPantryUseUp,
  textNamesFood,
} from "@norish/shared/lib/pantry";

import type { PantryData } from "./types";
import { olderThanHeld } from "../offline/version-order";

/**
 * The one merge of an entry the server sent into what a screen holds: an entry held at a newer
 * version stays, any other is replaced, and one not held is left out. Twice changes nothing.
 */
export function mergePantryUpdated(prev: PantryData, item: PantryIngredientDto): PantryData {
  return replaceEqualDeep(
    prev,
    prev.map((held) =>
      held.id === item.id && !olderThanHeld(item.version, held.version) ? item : held
    )
  );
}

/** `mergePantryUpdated`, and an entry not held joins the list. The announced row is also what fills
 * in the member and the Ingredient a tentative one could not know. */
export function mergePantryAdded(prev: PantryData, item: PantryIngredientDto): PantryData {
  return prev.some((held) => held.id === item.id)
    ? mergePantryUpdated(prev, item)
    : [...prev, item];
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
interface PantryWritten {
  rows: PantryData;
  entryId: string | null;
}

/** A food's entries. One the server has not resolved yet is matched on its name, like any text. */
function entriesOfFood(
  rows: PantryData,
  food: Pick<PantryIngredientDto, "id" | "ingredientId" | "name">,
  rules: SpellingRules
): PantryData {
  return rows.filter(
    (row) =>
      row.id === food.id ||
      (row.ingredientId && food.ingredientId
        ? row.ingredientId === food.ingredientId
        : textNamesFood(food.name, row, rules))
  );
}

/** The version goes up as the server's does, so a follow-up write sends the one this leaves. */
const withFields = (rows: PantryData, id: string, fields: PantryEntryFields): PantryData =>
  rows.map((row) => (row.id === id ? { ...row, ...fields, version: row.version + 1 } : row));

/** Adds an entry as the server will, by its folding rule. */
export function addPantryEntry(
  prev: PantryData,
  entry: PantryIngredientDto,
  today: string,
  rules: SpellingRules
): PantryWritten {
  const plan = foldPantryAdd(entriesOfFood(prev, entry, rules), entry, today);

  if (plan.action === "noop") return { rows: prev, entryId: plan.entryId };
  if (plan.action === "insert") {
    return { rows: [...prev, { ...entry, ...plan.fields }], entryId: plan.entryId };
  }
  const kept = prev.filter((row) => !plan.deleteIds.includes(row.id));

  return { rows: withFields(kept, plan.entryId, plan.fields), entryId: plan.entryId };
}

/** Edits an entry as the server will, folding it into one it then matches. */
export function editPantryEntry(
  prev: PantryData,
  entry: PantryIngredientDto,
  edit: PantryEntryEdit,
  rules: SpellingRules
): PantryWritten {
  const plan = foldPantryEdit(entriesOfFood(prev, entry, rules), entry.id, edit);

  if (plan.action !== "update") return { rows: prev, entryId: entry.id };
  const kept = plan.removeId ? mergePantryRemoved(prev, plan.removeId) : prev;

  return { rows: withFields(kept, plan.entryId, plan.fields), entryId: plan.entryId };
}

/** Uses up an entry as the server will: gone, or run out where it was its food's last. */
export function pantryEntryUsedUp(
  prev: PantryData,
  entry: PantryIngredientDto,
  rules: SpellingRules
): PantryWritten {
  const plan = foldPantryUseUp(entriesOfFood(prev, entry, rules), entry.id);

  if (plan.action === "runOut") {
    return { rows: withFields(prev, plan.entryId, plan.fields), entryId: plan.entryId };
  }

  return plan.action === "delete"
    ? { rows: mergePantryRemoved(prev, plan.entryId), entryId: null }
    : { rows: prev, entryId: entry.id };
}

/** Takes a food out of the Pantry: every entry of it goes. */
export function removePantryEntries(
  prev: PantryData,
  entry: PantryIngredientDto,
  rules: SpellingRules
): PantryData {
  const gone = new Set(entriesOfFood(prev, entry, rules).map((row) => row.id));

  return prev.filter((row) => !gone.has(row.id));
}
