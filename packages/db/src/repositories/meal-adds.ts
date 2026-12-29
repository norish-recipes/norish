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
      amount: plannedItemGroceries.amount,
      createdAt: plannedItemGroceries.createdAt,
    })
    .from(plannedItemGroceries)
    .where(isAnyOf(plannedItemGroceries.plannedItemId, [...unaware], "uuid"))
    .orderBy(plannedItemGroceries.createdAt, plannedItemGroceries.id);
  const lineIds = [
    ...new Set([...adds, ...shares].flatMap((food) => food.recipeIngredientId ?? [])),
  ];
  const lines = await tx
    .select({
      id: recipeIngredients.id,
      recipeId: recipeIngredients.recipeId,
      systemUsed: recipeIngredients.systemUsed,
      createdAt: recipeIngredients.createdAt,
    })
    .from(recipeIngredients)
    .where(isAnyOf(recipeIngredients.id, lineIds, "uuid"));
  const lineOf = new Map(lines.map((line) => [line.id, line]));

  type Share = (typeof shares)[number];

  const isOfFood = (share: Share, { plannedMeal, name }: T) =>
    share.mealId === plannedMeal?.id && mergeKey(share.name) === mergeKey(name);
  const isOfLine = (share: Share, add: T) =>
    !!add.recipeIngredientId && share.recipeIngredientId === add.recipeIngredientId;
  // A share whose line is gone is of a line made after it, never of one that was there before: an add
  // that landed after its line was replaced is bought twice, rather than a line beside it left out.
  // One of a line in the recipe's other measurements is of the line that says the same in these.
  const standsFor = (share: Share, { recipeIngredientId: id }: T) => {
    const line = id ? lineOf.get(id) : undefined;

    if (!share.recipeIngredientId) return !id || (!!line && line.createdAt > share.createdAt);
    const other = lineOf.get(share.recipeIngredientId);

    return (
      !!line && !!other && other.recipeId === line.recipeId && other.systemUsed !== line.systemUsed
    );
  };
  // Such a share is of one line only: another of the same food was left out. An extra (0) is no add.
  const free = new Set(
    shares.filter(
      (share) =>
        share.amount !== 0 && !adds.some((add) => isOfFood(share, add) && isOfLine(share, add))
    )
  );

  return adds.filter((add) => {
    if (!add.plannedMeal || !unaware.has(add.plannedMeal.id)) return true;
    if (shares.some((share) => isOfFood(share, add) && isOfLine(share, add))) return false;
    const found = [...free].find((share) => isOfFood(share, add) && standsFor(share, add));

    if (!found) return true;
    for (const share of free) {
      const line = share.recipeIngredientId;

      if (share === found || (line && line === found.recipeIngredientId && isOfFood(share, add)))
        free.delete(share);
    }

    return false;
  });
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
