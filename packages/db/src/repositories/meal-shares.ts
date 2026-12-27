/** The rows of Planned Meals' shares, written with the grocery lines they are on; every writer here
 * runs in the transaction that writes the lines, under the grocery list's lock. */
import { and, eq, inArray } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";

import type { DbTransaction } from "@norish/db/drizzle";
import type { PlannedMealRef } from "@norish/shared/contracts/zod";
import { plannedItemGroceries, plannedItems } from "@norish/db/schema";

import { isAnyOf } from "./array-params";
import { ForeignHouseholdReferenceError } from "./household-rows";

const qb = new QueryBuilder();

/** The shares the household's meals have on these lines, those that stay off left out. */
const sharesOn = (householdId: string, groceryIds: readonly string[]) =>
  and(
    isAnyOf(plannedItemGroceries.groceryId, groceryIds, "uuid"),
    eq(plannedItemGroceries.off, false),
    inArray(
      plannedItemGroceries.plannedItemId,
      qb
        .select({ id: plannedItems.id })
        .from(plannedItems)
        .where(eq(plannedItems.householdId, householdId))
    )
  );

/** One add as it landed on a line, and the meal it is for, if any. */
export interface LandedAdd {
  groceryId: string;
  plannedMeal?: PlannedMealRef | null;
  recipeIngredientId?: string | null;
  name: string | null;
  unit: string | null;
  amount: number | null;
}

/** The household's meals among these that exist, held until the commit; another's is refused. */
async function holdMeals(tx: DbTransaction, householdId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await tx
    .select({ id: plannedItems.id, householdId: plannedItems.householdId })
    .from(plannedItems)
    .where(isAnyOf(plannedItems.id, ids, "uuid"))
    .orderBy(plannedItems.id)
    .for("key share");

  if (rows.some((row) => row.householdId !== householdId)) {
    throw new ForeignHouseholdReferenceError();
  }

  return new Set(rows.map((row) => row.id));
}

/**
 * Records each add's share of the line it landed on. An add for a meal that is gone, or for none,
 * is followed by nothing, and marks its line as holding more than its meals need.
 */
export async function recordMealShares(
  tx: DbTransaction,
  householdId: string,
  adds: readonly LandedAdd[],
  /** The lines that were on the list before these adds merged into them. */
  mergedIds: readonly string[]
): Promise<void> {
  const meals = await holdMeals(tx, householdId, [
    ...new Set(adds.flatMap(({ plannedMeal }) => plannedMeal?.id ?? [])),
  ]);
  const held =
    mergedIds.length > 0
      ? await tx
          .select({ groceryId: plannedItemGroceries.groceryId, mixed: plannedItemGroceries.mixed })
          .from(plannedItemGroceries)
          .where(sharesOn(householdId, mergedIds))
      : [];
  const followed = new Set(held.map((share) => share.groceryId));
  const mixed = new Set<string | null>([
    ...mergedIds.filter((id) => !followed.has(id)),
    ...held.flatMap((share) => (share.mixed ? [share.groceryId] : [])),
    ...adds.flatMap((add) =>
      add.plannedMeal && meals.has(add.plannedMeal.id) ? [] : [add.groceryId]
    ),
  ]);
  const newlyMixed = held.flatMap(({ groceryId, mixed: already }) =>
    groceryId && !already && mixed.has(groceryId) ? [groceryId] : []
  );

  if (newlyMixed.length > 0) {
    await tx
      .update(plannedItemGroceries)
      .set({ mixed: true })
      .where(sharesOn(householdId, newlyMixed));
  }
  const shares = adds.flatMap(({ plannedMeal, groceryId, recipeIngredientId, ...food }) =>
    plannedMeal && meals.has(plannedMeal.id)
      ? [
          {
            plannedItemId: plannedMeal.id,
            groceryId,
            recipeIngredientId,
            name: food.name,
            unit: food.unit,
            amount: food.amount,
            servings: plannedMeal.servings,
            // An add without an amount counts as one where it merges.
            held: food.amount ?? 1,
            heldServings: plannedMeal.servings,
            mixed: mixed.has(groceryId),
          },
        ]
      : []
  );

  if (shares.length > 0) await tx.insert(plannedItemGroceries).values(shares);
}

/** These lines left the list: what meals had on an open one stays off, on a ticked one is bought. */
export async function settleRemovedLines(
  tx: DbTransaction,
  householdId: string,
  removed: ReadonlyArray<{ id: string; isDone: boolean }>
): Promise<void> {
  const open = removed.flatMap((line) => (line.isDone ? [] : [line.id]));

  if (open.length === 0) return;
  await tx.update(plannedItemGroceries).set({ off: true }).where(sharesOn(householdId, open));
}

const written = (text: string | null) => text?.trim().toLowerCase() || null;

/** An edited line that no longer reads as a share's food or unit follows that share's meal no more. */
export async function endRenamedShares(
  tx: DbTransaction,
  householdId: string,
  line: { id: string; name: string | null; unit: string | null }
): Promise<void> {
  const shares = await tx
    .select({
      id: plannedItemGroceries.id,
      name: plannedItemGroceries.name,
      unit: plannedItemGroceries.unit,
    })
    .from(plannedItemGroceries)
    .where(sharesOn(householdId, [line.id]));
  const ended = shares.filter(
    ({ name, unit }) => written(name) !== written(line.name) || written(unit) !== written(line.unit)
  );

  if (ended.length === 0) return;
  await tx
    .update(plannedItemGroceries)
    .set({ groceryId: null, off: true })
    .where(
      inArray(
        plannedItemGroceries.id,
        ended.map((share) => share.id)
      )
    );
}
