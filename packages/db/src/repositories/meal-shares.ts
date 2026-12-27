/** The rows of Planned Meals' shares, written with the grocery lines they are on; every writer here
 * runs in the transaction that writes the lines, under the grocery list's lock. */
import { and, asc, eq, inArray, or } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";

import type { DbTransaction } from "@norish/db/drizzle";
import type { PlannedMealRef } from "@norish/shared/contracts/zod";
import { plannedItemGroceries, plannedItems, recipeIngredients, recipes } from "@norish/db/schema";
import { mergeKey } from "@norish/shared/lib/grocery-names";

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

/**
 * Holds the recipes these meals and their shares are from, and those of these recipe lines, first of
 * the rows a write to plans or groceries takes: deleting a recipe or its lines reaches all of them.
 */
export async function holdMealRecipes(
  tx: DbTransaction,
  mealIds: readonly string[],
  recipeLineIds: readonly string[] = []
): Promise<void> {
  if (mealIds.length + recipeLineIds.length === 0) return;
  const ofMeals = qb
    .select({ id: plannedItems.recipeId })
    .from(plannedItems)
    .where(isAnyOf(plannedItems.id, mealIds, "uuid"));
  const ofShares = qb
    .select({ id: recipeIngredients.recipeId })
    .from(plannedItemGroceries)
    .innerJoin(recipeIngredients, eq(plannedItemGroceries.recipeIngredientId, recipeIngredients.id))
    .where(isAnyOf(plannedItemGroceries.plannedItemId, mealIds, "uuid"));
  const ofLines = qb
    .select({ id: recipeIngredients.recipeId })
    .from(recipeIngredients)
    .where(isAnyOf(recipeIngredients.id, recipeLineIds, "uuid"));

  await tx
    .select({ id: recipes.id })
    .from(recipes)
    .where(
      or(inArray(recipes.id, ofMeals), inArray(recipes.id, ofShares), inArray(recipes.id, ofLines))
    )
    .orderBy(asc(recipes.id))
    .for("share");
}

/** The household's meals among these that exist, held until the commit, by their servings; a note
 * is none, another household's is refused. */
export async function holdMeals(
  tx: DbTransaction,
  householdId: string,
  ids: readonly string[]
): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select({
      id: plannedItems.id,
      householdId: plannedItems.householdId,
      itemType: plannedItems.itemType,
      servings: plannedItems.servings,
      recipeServings: recipes.servings,
    })
    .from(plannedItems)
    .leftJoin(recipes, eq(plannedItems.recipeId, recipes.id))
    .where(isAnyOf(plannedItems.id, ids, "uuid"))
    .orderBy(plannedItems.id)
    .for("key share", { of: plannedItems });

  if (rows.some((row) => row.householdId !== householdId)) {
    throw new ForeignHouseholdReferenceError();
  }

  return new Map(
    rows.flatMap((row) =>
      row.itemType === "recipe" ? [[row.id, row.servings ?? row.recipeServings ?? 1]] : []
    )
  );
}

/** These meals are followed no more: their groceries stay, as a part of the line no meal needs. */
export async function endMealShares(tx: DbTransaction, mealIds: readonly string[]): Promise<void> {
  if (mealIds.length === 0) return;
  const ended = await tx
    .delete(plannedItemGroceries)
    .where(isAnyOf(plannedItemGroceries.plannedItemId, mealIds, "uuid"))
    .returning({
      groceryId: plannedItemGroceries.groceryId,
      held: plannedItemGroceries.held,
      mixed: plannedItemGroceries.mixed,
      off: plannedItemGroceries.off,
    });
  const left = ended.flatMap(({ groceryId, held, mixed, off }) =>
    groceryId && !off && (held !== 0 || mixed) ? [groceryId] : []
  );

  if (left.length === 0) return;
  await tx
    .update(plannedItemGroceries)
    .set({ mixed: true })
    .where(isAnyOf(plannedItemGroceries.groceryId, left, "uuid"));
}

/**
 * Records each add's share of the line it landed on. An add for a meal that is gone, or for none,
 * is followed by nothing, and marks its line as holding more than its meals need.
 */
export async function recordMealShares(
  tx: DbTransaction,
  householdId: string,
  /** The meals the adds name that exist, by id (`holdMeals`). */
  meals: ReadonlyMap<string, number>,
  adds: readonly LandedAdd[],
  /** The lines that were on the list before these adds merged into them. */
  mergedIds: readonly string[]
): Promise<void> {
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
            mixed: mixed.has(groceryId),
          },
        ]
      : []
  );

  if (shares.length > 0) await tx.insert(plannedItemGroceries).values(shares);
}

/** These lines left the list: what meals had on an open one stays off, on a ticked one is bought; one
 * without an amount says nothing of how much was, so no more of it is asked for. */
export async function settleRemovedLines(
  tx: DbTransaction,
  householdId: string,
  removed: ReadonlyArray<{ id: string; isDone: boolean; amount: string | null }>
): Promise<void> {
  const off = removed.flatMap((line) => (line.isDone && line.amount !== null ? [] : [line.id]));

  if (off.length === 0) return;
  await tx.update(plannedItemGroceries).set({ off: true }).where(sharesOn(householdId, off));
}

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
    ({ name, unit }) =>
      mergeKey(name) !== mergeKey(line.name) || mergeKey(unit) !== mergeKey(line.unit)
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
