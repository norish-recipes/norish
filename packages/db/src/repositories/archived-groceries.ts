import type { SQL } from "drizzle-orm";
import { and, count, eq, lte, max } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { GroceryNameCount } from "@norish/shared/lib/grocery-names";
import { db } from "@norish/db/drizzle";
import { archivedGroceries, groceries } from "@norish/db/schema";

import { householdRow } from "./household-rows";

/** What a deleted grocery returns for an Archived Grocery to remember. */
const REMEMBERED = {
  name: groceries.name,
  createdAt: groceries.createdAt,
  updatedAt: groceries.updatedAt,
};

type RemovedGrocery = { name: string | null; createdAt: Date; updatedAt: Date };

/** Remembers groceries a bulk removal deleted as Archived Groceries, in the deleting transaction. */
async function rememberArchivedGroceries(
  tx: DbTransaction,
  householdId: string,
  removed: RemovedGrocery[]
): Promise<void> {
  const named = removed.flatMap(({ name, createdAt, updatedAt }) =>
    name ? [{ householdId, name, createdAt, updatedAt }] : []
  );

  if (named.length > 0) await tx.insert(archivedGroceries).values(named);
}

/** Deletes the household's groceries at their versions where `condition` holds; `remember` keeps
 * each as an Archived Grocery in the same transaction. */
export async function deleteGroceriesAt(
  tx: DbTransaction,
  householdId: string,
  items: Array<{ id: string; version: number }>,
  { condition, remember }: { condition?: SQL; remember: boolean }
): Promise<{ deletedIds: string[]; staleIds: string[] }> {
  const deletedIds: string[] = [];
  const staleIds: string[] = [];
  const removed: RemovedGrocery[] = [];

  for (const item of items) {
    const [deleted] = await tx
      .delete(groceries)
      .where(and(householdRow(groceries, householdId, item.id, item.version), condition))
      .returning(REMEMBERED);

    if (deleted) {
      deletedIds.push(item.id);
      removed.push(deleted);
    } else {
      staleIds.push(item.id);
    }
  }

  if (remember) await rememberArchivedGroceries(tx, householdId, removed);

  return { deletedIds, staleIds };
}

/** The nightly cleanup: Archived Groceries last changed before `beforeDate`. */
export async function deleteArchivedGroceriesBefore(beforeDate: string): Promise<number> {
  const result = await db
    .delete(archivedGroceries)
    .where(lte(archivedGroceries.updatedAt, new Date(beforeDate)));

  return result.rowCount ?? 0;
}

/** How many Archived Grocery rows the household holds by this name. */
export async function countArchivedGroceriesNamed(
  householdId: string,
  name: string
): Promise<number> {
  return await db.$count(
    archivedGroceries,
    and(eq(archivedGroceries.householdId, householdId), eq(archivedGroceries.name, name))
  );
}

/** The household's Archived Groceries by written name, with how many and the newest created. */
export async function listArchivedGroceryNames(householdId: string): Promise<GroceryNameCount[]> {
  const rows = await db
    .select({
      name: archivedGroceries.name,
      count: count(),
      newest: max(archivedGroceries.createdAt),
    })
    .from(archivedGroceries)
    .where(eq(archivedGroceries.householdId, householdId))
    .groupBy(archivedGroceries.name);

  return rows.flatMap(({ name, count, newest }) => (newest ? [{ name, count, newest }] : []));
}
