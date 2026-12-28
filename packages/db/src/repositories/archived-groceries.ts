import type { SQL } from "drizzle-orm";
import { and, eq, lte } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import { db } from "@norish/db/drizzle";
import {
  archivedGroceries,
  groceries,
  groceryClears,
  plannedItemGroceries,
} from "@norish/db/schema";

import { isAnyOf } from "./array-params";
import { sharesAfterClear } from "./grocery-clear-shares";
import { householdRow } from "./household-rows";
import { settleRemovedLines } from "./meal-shares";

type RemovedGrocery = typeof groceries.$inferSelect;

/** Remembers groceries a bulk removal deleted as Archived Groceries, in the deleting transaction. */
async function rememberArchivedGroceries(
  tx: DbTransaction,
  householdId: string,
  removed: RemovedGrocery[]
): Promise<string[]> {
  const shares = await tx
    .selectDistinct({ groceryId: plannedItemGroceries.groceryId })
    .from(plannedItemGroceries)
    .where(
      isAnyOf(
        plannedItemGroceries.groceryId,
        removed.map((line) => line.id),
        "uuid"
      )
    );
  const forMeals = new Set(shares.map((share) => share.groceryId));
  const named = removed.flatMap(({ id, name, recipeIngredientId, createdAt, updatedAt }) => {
    const writtenByHand = recipeIngredientId === null && !forMeals.has(id);

    return name ? [{ householdId, name, writtenByHand, createdAt, updatedAt }] : [];
  });

  if (named.length === 0) return [];
  const archived = await tx
    .insert(archivedGroceries)
    .values(named)
    .returning({ id: archivedGroceries.id });

  return archived.map((row) => row.id);
}

/** Deletes the household's groceries at their versions where `condition` holds; `remember` keeps
 * each as an Archived Grocery in the same transaction, and `clearId` what an Undo needs. */
export async function deleteGroceriesAt(
  tx: DbTransaction,
  householdId: string,
  items: Array<{ id: string; version: number }>,
  { condition, remember, clearId }: { condition?: SQL; remember: boolean; clearId?: string }
): Promise<{ deletedIds: string[]; staleIds: string[] }> {
  const deletedIds: string[] = [];
  const staleIds: string[] = [];
  const removed: RemovedGrocery[] = [];

  for (const item of items) {
    const [deleted] = await tx
      .delete(groceries)
      .where(and(householdRow(groceries, householdId, item.id, item.version), condition))
      .returning();

    if (deleted) {
      deletedIds.push(item.id);
      removed.push(deleted);
    } else {
      staleIds.push(item.id);
    }
  }

  const mixedIds = await settleRemovedLines(tx, householdId, removed);
  const archivedIds = remember ? await rememberArchivedGroceries(tx, householdId, removed) : [];

  // Sent again after a lost answer it removes nothing, and keeps the Undo of the first time.
  if (clearId && removed.length > 0) {
    const lines = removed.map((line) => ({
      ...line,
      createdAt: line.createdAt.toISOString(),
      updatedAt: line.updatedAt.toISOString(),
    }));
    const undo = { lines, archivedIds, mixedIds, ...(await sharesAfterClear(tx, deletedIds)) };

    await tx.insert(groceryClears).values({ id: clearId, householdId, undo }).onConflictDoNothing();
  }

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
