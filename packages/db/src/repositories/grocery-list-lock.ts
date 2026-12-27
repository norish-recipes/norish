import type { SQL } from "drizzle-orm";
import { asc, eq } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import { holdLock } from "@norish/db/drizzle";
import { plannedItems, recipes } from "@norish/db/schema";

import { shareTree } from "./ingredient-tree-lock";

/**
 * Hold the household's list until the transaction ends. Every write of several of its rows, or of
 * meals' shares of them, takes this before its first, so two such writes wait rather than deadlock.
 * A move of foods or households writes any list's rows, so the tree is shared first (`lockTree`).
 */
export async function lockGroceryList(tx: DbTransaction, householdId: string) {
  await shareTree(tx);
  await holdLock(tx, `groceries:${householdId}`);
}

/** The households whose plan has an entry for the recipes `where` matches, in id order. */
async function householdsPlanning(tx: DbTransaction, where: SQL | undefined): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ householdId: plannedItems.householdId })
    .from(plannedItems)
    .innerJoin(recipes, eq(plannedItems.recipeId, recipes.id))
    .where(where)
    .orderBy(asc(plannedItems.householdId));

  return rows.map((row) => row.householdId);
}

/** Holds the lists the plans of these recipes add to, before the recipes themselves are locked. The
 * answer says, once they are, whether another household planned one first: then start afresh. */
export async function lockListsPlanning(
  tx: DbTransaction,
  where: SQL | undefined
): Promise<() => Promise<boolean>> {
  const held = await householdsPlanning(tx, where);

  for (const householdId of held) await lockGroceryList(tx, householdId);

  return async () => (await householdsPlanning(tx, where)).some((id) => !held.includes(id));
}
