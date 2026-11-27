import { setTimeout as sleep } from "node:timers/promises";
import { eq, inArray } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import { db } from "@norish/db/drizzle";
import { households, householdUsers } from "@norish/db/schema";

import { isConstraintViolation, isRetryableConflict } from "./constraint-violation";

/** Locks the households in id order, so two moves never wait on each other in a cycle. */
export async function lockHouseholds(tx: DbTransaction, ids: string[]) {
  return await tx
    .select({
      id: households.id,
      name: households.name,
      adminUserId: households.adminUserId,
      joinCode: households.joinCode,
      joinCodeExpiresAt: households.joinCodeExpiresAt,
    })
    .from(households)
    .where(inArray(households.id, ids))
    .orderBy(households.id)
    .for("update");
}

export async function householdIdIn(tx: DbTransaction, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ householdId: householdUsers.householdId })
    .from(householdUsers)
    .where(eq(householdUsers.userId, userId));

  return row?.householdId ?? null;
}

/** The account left the household it was read in before that household's lock landed. */
export const MOVED = Symbol("moved");

/** How many fresh transactions an operation tries on an account that keeps moving. */
export const MOVED_ATTEMPTS = 3;

/** How many times a locked membership write runs again after losing a deadlock to a household write. */
const DEADLOCK_ATTEMPTS = 3;
const DEADLOCK_BACKOFF_MS = 50;

/** Runs a locked membership write afresh when Postgres picks it as a deadlock victim or a merge
 * met a name a housemate gave a food meanwhile (`retryUnique`), which no row lock covers. */
export async function lockedTransaction<T>(
  work: (tx: DbTransaction) => Promise<T>,
  { retryUnique = false }: { retryUnique?: boolean } = {}
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(work);
    } catch (error) {
      const retryable =
        isRetryableConflict(error) || (retryUnique && isConstraintViolation(error, "23505"));

      if (attempt >= DEADLOCK_ATTEMPTS || !retryable) throw error;
      // Retried at once, it can take the household back before the winner and deadlock again.
      await sleep(DEADLOCK_BACKOFF_MS * attempt);
    }
  }
}

/** Runs `work` in a fresh transaction while it finds the account MOVED, then gives `givenUp`. */
export async function retryWhileMoved<T, G>(
  givenUp: G,
  work: (tx: DbTransaction) => Promise<T | typeof MOVED>,
  options?: { retryUnique?: boolean }
): Promise<T | G> {
  for (let attempt = 0; attempt < MOVED_ATTEMPTS; attempt++) {
    const result = await lockedTransaction(work, options);

    if (result !== MOVED) return result;
  }

  return givenUp;
}

/** Locks the account's household; every move of the account locks it first, so it stays put. */
export async function lockHouseholdOf(tx: DbTransaction, userId: string) {
  const current = await householdIdIn(tx, userId);

  if (!current) return null;

  const [household] = await lockHouseholds(tx, [current]);

  return household && (await householdIdIn(tx, userId)) === current ? household : MOVED;
}
