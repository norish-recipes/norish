import { and, eq, lte } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import { db } from "@norish/db/drizzle";
import { archivedGroceries, groceries } from "@norish/db/schema";

/** What a deleted grocery returns for an Archived Grocery to remember. */
export const REMEMBERED = {
  name: groceries.name,
  createdAt: groceries.createdAt,
  updatedAt: groceries.updatedAt,
};

export type RemovedGrocery = { name: string | null; createdAt: Date; updatedAt: Date };

/** Remembers groceries a bulk removal deleted as Archived Groceries, in the deleting transaction. */
export async function rememberArchivedGroceries(
  tx: DbTransaction,
  householdId: string,
  removed: RemovedGrocery[]
): Promise<void> {
  const named = removed.flatMap(({ name, createdAt, updatedAt }) =>
    name ? [{ householdId, name, createdAt, updatedAt }] : []
  );

  if (named.length > 0) await tx.insert(archivedGroceries).values(named);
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
