import type { DbTransaction } from "@norish/db/drizzle";
import { holdLock, shareLock } from "@norish/db/drizzle";

const TREE = "ingredient-tree";

/** The first lock of any transaction that takes it: a move of foods or households holds it, a
 * Pantry write shares it (`shareTree`), and no transaction that shares it may go on to hold it. */
export async function lockTree(tx: DbTransaction): Promise<void> {
  await holdLock(tx, TREE);
}

/** A Pantry write's side of `lockTree`: no food or household moves until it commits. */
export async function shareTree(tx: DbTransaction): Promise<void> {
  await shareLock(tx, TREE);
}
