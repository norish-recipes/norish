import type { QueryClient } from "@tanstack/react-query";
import { replaceEqualDeep } from "@tanstack/react-query";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryFields } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import {
  foldPantryAdd,
  foldPantrySave,
  groupPantryEntries,
  PANTRY_SAVE_ENTRIES_MAX,
  pantrySaveIds,
} from "@norish/shared/lib/pantry";

import type { PantryData } from "./types";
import { MUTATION_SEND_TIMEOUT_MS } from "../offline/outbox-link";
import { olderThanHeld } from "../offline/version-order";

/** Pantry writes go one at a time, in the order made: each is sent at the version the one before it
 * bumped in the cache, so one sent ahead would be refused as stale, or name an entry not there. */
export const PANTRY_WRITES_SCOPE = { id: "pantry-writes" };

/** Resolves once every Pantry write made before it has settled: a turn of its own in their order. One
 * that never settles holds it no longer than their sends may take, and one more. */
export async function pantryWritesSettled(queryClient: QueryClient): Promise<void> {
  const cache = queryClient.getMutationCache();
  const ahead = cache.findAll({
    status: "pending",
    predicate: ({ options }) => options.scope?.id === PANTRY_WRITES_SCOPE.id,
  });

  if (ahead.length === 0) return;
  const turn = cache.build(queryClient, { scope: PANTRY_WRITES_SCOPE, mutationFn: async () => {} });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const overdue = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, MUTATION_SEND_TIMEOUT_MS * (ahead.length + 1));
  });

  await Promise.race([turn.execute(undefined), overdue]);
  clearTimeout(timer);
}

/** Per cache, the entry ids the server said are gone. A removal carries no version and arrives on a
 * subscription of its own, so without these an add landing after it would bring the entry back. */
const goneEntries = new WeakMap<QueryClient, Set<string>>();

export function goneEntriesOf(queryClient: QueryClient): Set<string> {
  const gone = goneEntries.get(queryClient) ?? new Set<string>();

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
  gone: ReadonlySet<string> = new Set()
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

/** What the server said of the Pantry: entries as it holds them, and the ids gone in the same write. */
export interface PantryChange {
  entries: readonly PantryIngredientDto[];
  removedIds?: readonly string[];
}

/** The one merge of what the server said, all of it at once. `writing`, a write of this screen's may
 * have taken an entry it lacks off it, so that shows only in the place of a row held: a read follows. */
export function mergePantryChange(
  prev: PantryData,
  { entries, removedIds = [] }: PantryChange,
  { gone, writing }: { gone: ReadonlySet<string>; writing: boolean }
): PantryData {
  const holds = (id: string) => prev.some((held) => held.id === id);
  const shown = entries.filter(({ id }) => !writing || holds(id) || removedIds.some(holds));

  return shown.reduce(
    (rows, item) => mergePantryEntry(rows, item, gone),
    removedIds.reduce(mergePantryRemoved, prev)
  );
}

/** The rows without the run-out entry of a food that has entries at home, as the server keeps them. */
export function withoutOvertaken(rows: PantryData, rules: SpellingRules): PantryData {
  if (!rows.some((row) => row.runOut)) return rows;
  const overtaken = groupPantryEntries(rows, rules)
    .filter((food) => food.some((entry) => !entry.runOut))
    .flatMap((food) => food.filter((entry) => entry.runOut));

  return overtaken.length === 0 ? rows : rows.filter((row) => !overtaken.includes(row));
}

/** An add still waiting for its echo: its member is not known until the server announces the row. */
export function isUnsyncedPantryItem(item: PantryIngredientDto): boolean {
  return item.userId === "";
}

/** The Pantry as an optimistic add leaves it, and the entry it ends up in. */
interface PantryAdded {
  rows: PantryData;
  entryId: string;
}

/** The entries with those `gone` left out and those `changed` at their next version, as the server's
 * are, so a follow-up write sends the one this leaves. */
function applyFold(
  prev: PantryData,
  gone: readonly string[],
  changed: ReadonlyArray<{ id: string; fields: PantryEntryFields }>
): PantryData {
  const fields = new Map(changed.map((entry) => [entry.id, entry.fields]));

  return prev
    .filter((row) => !gone.includes(row.id))
    .map((row) =>
      fields.has(row.id) ? { ...row, ...fields.get(row.id), version: row.version + 1 } : row
    );
}

/** Adds an entry as the server will, folding it into its food's entries, those `ofFood`. */
export function addPantryEntry(
  prev: PantryData,
  entry: PantryIngredientDto,
  ofFood: PantryData,
  today: string
): PantryAdded {
  const plan = foldPantryAdd(ofFood, entry, today);
  const { entryId } = plan;

  if (plan.action === "noop") return { rows: prev, entryId };
  if (plan.action === "insert") {
    // A restock is named as the run-out entry it takes the place of.
    const { id, userId, version } = entry;
    const named = ofFood.find((row) => plan.deleteIds.includes(row.id)) ?? entry;

    return {
      rows: [
        ...applyFold(prev, plan.deleteIds, []),
        { ...named, id, userId, version, ...plan.fields },
      ],
      entryId,
    };
  }

  return { rows: applyFold(prev, plan.deleteIds, [{ id: entryId, fields: plan.fields }]), entryId };
}

/** Saves one food's changes as the server will; null where it would refuse them: stale, or more than
 * one save may name. */
export function savePantryEntries(
  prev: PantryData,
  save: PantryFoodSaveInput,
  rules: SpellingRules,
  today: string
): PantryData | null {
  if (save.entries.length > PANTRY_SAVE_ENTRIES_MAX) return null;
  const ids = pantrySaveIds(save);
  const [food, another] = groupPantryEntries(prev, rules).filter((entries) =>
    entries.some(({ id }) => ids.includes(id))
  );
  const [sibling] = food ?? [];

  if (!food || !sibling || another) return null;
  const plan = foldPantrySave(food, save, today);

  return (
    plan && [
      ...applyFold(prev, plan.removedIds, plan.updated),
      ...plan.added.map(({ id, fields }) => ({ ...sibling, id, ...fields, version: 1 })),
    ]
  );
}
