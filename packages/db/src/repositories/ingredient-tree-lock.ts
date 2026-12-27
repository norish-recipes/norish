import type { DbTransaction } from "@norish/db/drizzle";
import { holdLock, shareLock } from "@norish/db/drizzle";

const TREE = "ingredient-tree";

/** The first lock of any transaction that takes it: a move of foods or households holds it, a Pantry
 * or grocery list write shares it (`shareTree`), and none that shares it may go on to hold it. */
export async function lockTree(tx: DbTransaction): Promise<void> {
  await holdLock(tx, TREE);
}

/** The side of `lockTree` a write shares: no food or household moves until it commits. */
export async function shareTree(tx: DbTransaction): Promise<void> {
  await shareLock(tx, TREE);
}
