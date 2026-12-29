/** What was added to the grocery list for Planned Meals: which had an add, and an add's Undo. */
import { and, eq, gte } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { GroceryDto } from "@norish/shared/contracts/dto/groceries";
import type { MealAdd } from "@norish/shared/contracts/zod";
import { db, withTransaction } from "@norish/db/drizzle";
import {
  groceries,
  plannedItemGroceries,
  plannedItems,
  recipeIngredients,
} from "@norish/db/schema";
import { mergeKey } from "@norish/shared/lib/grocery-names";
import { groupBy } from "@norish/shared/lib/group-by";
import { followServings } from "@norish/shared/lib/meal-groceries";

import type { FollowedGroceries } from "./meal-groceries";
import type { LandedAdd } from "./meal-shares";
import { isAnyOf } from "./array-params";
import { updateGroceries } from "./groceries";
import { ForeignHouseholdReferenceError, householdRows } from "./household-rows";
import { lockPlanAndGroceries } from "./planned-items";

/** The household's meals from `from` on that groceries were added for, whatever became of those. */
export async function listAddedMeals(householdId: string, from: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: plannedItems.id })
    .from(plannedItems)
    .innerJoin(plannedItemGroceries, eq(plannedItemGroceries.plannedItemId, plannedItems.id))
    .where(and(eq(plannedItems.householdId, householdId), gte(plannedItems.date, from)));

  return rows.map((row) => row.id);
}

type MealFood = Pick<LandedAdd, "recipeIngredientId" | "name">;

/**
 * These adds without the foods another add had for a meal the adding device thought had none, as one
 * Queued offline may: they would be bought twice. The caller holds the grocery list and the meals.
 */
export async function withoutAddedElsewhere<T extends MealFood & Pick<LandedAdd, "plannedMeal">>(
  tx: DbTransaction,
  adds: readonly T[]
): Promise<T[]> {
  const unaware = new Set(
    adds.flatMap(({ plannedMeal }) => (plannedMeal?.addedBefore === false ? plannedMeal.id : []))
  );

  if (unaware.size === 0) return [...adds];
  const shares = await tx
    .select({
      mealId: plannedItemGroceries.plannedItemId,
      recipeIngredientId: plannedItemGroceries.recipeIngredientId,
      name: plannedItemGroceries.name,
      createdAt: plannedItemGroceries.createdAt,
    })
    .from(plannedItemGroceries)
    .where(isAnyOf(plannedItemGroceries.plannedItemId, [...unaware], "uuid"));
  const lineIds = [...new Set(adds.flatMap((add) => add.recipeIngredientId ?? []))];
  const lines = await tx
    .select({ id: recipeIngredients.id, createdAt: recipeIngredients.createdAt })
    .from(recipeIngredients)
    .where(isAnyOf(recipeIngredients.id, lineIds, "uuid"));
  const madeAt = new Map(lines.map((line) => [line.id, line.createdAt]));
  // One food is the same name on the same line, or on none on both sides. A share whose line is gone
  // is of the line that took its place, never of one that was beside it all along.
  const isOf = (share: (typeof shares)[number], { name, recipeIngredientId: line }: MealFood) =>
    mergeKey(share.name) === mergeKey(name) &&
    (share.recipeIngredientId === (line ?? null) ||
      (!share.recipeIngredientId && !!line && (madeAt.get(line) ?? 0) > share.createdAt));

  return adds.filter(
    ({ plannedMeal, ...add }) =>
      !plannedMeal ||
      !unaware.has(plannedMeal.id) ||
      !shares.some((share) => share.mealId === plannedMeal.id && isOf(share, add))
  );
}

/**
 * Takes an add's shares back off its open lines, and removes the lines nothing else needs. What was
 * ticked since is bought: that line and its share stay. A second Undo finds nothing to take, and
 * another household's add is refused.
 */
export async function undoMealAdd(
  householdId: string,
  { shareIds, unamounted }: MealAdd
): Promise<FollowedGroceries> {
  return withTransaction(async (tx) => {
    const added = await tx
      .select({ mealId: plannedItems.id, householdId: plannedItems.householdId })
      .from(plannedItemGroceries)
      .innerJoin(plannedItems, eq(plannedItemGroceries.plannedItemId, plannedItems.id))
      .where(isAnyOf(plannedItemGroceries.id, shareIds, "uuid"));

    if (added.some((share) => share.householdId !== householdId)) {
      throw new ForeignHouseholdReferenceError();
    }

    await lockPlanAndGroceries(tx, householdId, [...new Set(added.map((share) => share.mealId))]);
    // Read again under the lock: another write may have ended or moved some meanwhile.
    const own = (
      await tx
        .select({ share: plannedItemGroceries })
        .from(plannedItemGroceries)
        .innerJoin(plannedItems, eq(plannedItemGroceries.plannedItemId, plannedItems.id))
        .where(
          and(
            eq(plannedItems.householdId, householdId),
            isAnyOf(plannedItemGroceries.id, shareIds, "uuid")
          )
        )
    ).map((row) => row.share);
    const lineIds = [...new Set(own.flatMap((share) => share.groceryId ?? []))];
    const lines = await tx
      .select({ id: groceries.id, amount: groceries.amount, isDone: groceries.isDone })
      .from(groceries)
      .where(householdRows(groceries, householdId, lineIds));
    const onLines = groupBy(
      await tx
        .select()
        .from(plannedItemGroceries)
        .where(isAnyOf(plannedItemGroceries.groceryId, lineIds, "uuid")),
      (share) => share.groceryId!
    );
    const undone = new Set(own.map((share) => share.id));
    const open = new Set(lines.flatMap((line) => (line.isDone ? [] : [line.id])));
    const { changed, gone } = followServings(
      own.filter((share) => share.endedBy === null),
      lines.map((line) => ({
        ...line,
        amount: line.amount === null ? null : Number(line.amount),
        shared: onLines
          .get(line.id)!
          .some(
            ({ id, held, mixed, endedBy }) =>
              endedBy === null && (mixed || (!undone.has(id) && held !== 0))
          ),
      })),
      0
    );
    let updated: GroceryDto[] = [];

    if (changed.length > 0) {
      updated = await updateGroceries(
        // A merge counts a line without an amount as one: such a line has none again.
        changed.map(({ id, amount }) => ({
          id,
          amount: amount === 1 && unamounted.includes(id) ? null : amount,
        })),
        householdId,
        tx
      );
    }
    // Not a member's deletion, so no food is ended: the meal can be added again.
    if (gone.length > 0) {
      await tx.delete(groceries).where(householdRows(groceries, householdId, gone));
    }
    const taken = own.filter(
      (share) => share.endedBy !== null || (share.groceryId && open.has(share.groceryId))
    );

    if (taken.length > 0) {
      await tx.delete(plannedItemGroceries).where(
        isAnyOf(
          plannedItemGroceries.id,
          taken.map((share) => share.id),
          "uuid"
        )
      );
    }

    return { changed: updated, deletedIds: gone, created: [], shifted: [] };
  });
}
