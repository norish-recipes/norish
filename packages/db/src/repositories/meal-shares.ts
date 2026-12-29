/** The rows of Planned Meals' shares, written with the grocery lines they are on; every writer here
 * runs in the transaction that writes the lines, under the grocery list's lock. */
import type { SQL } from "drizzle-orm";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";

import type { DbTransaction } from "@norish/db/drizzle";
import type { PlannedMealRef } from "@norish/shared/contracts/zod";
import { plannedItemGroceries, plannedItems, recipeIngredients, recipes } from "@norish/db/schema";
import { mergeKey } from "@norish/shared/lib/grocery-names";
import { groupBy } from "@norish/shared/lib/group-by";
import { foodKey, shareOutCut } from "@norish/shared/lib/meal-groceries";

import { isAnyOf } from "./array-params";
import { ForeignHouseholdReferenceError } from "./household-rows";

const qb = new QueryBuilder();

/** Every share the household's meals have on these lines, ended ones too. */
const allSharesOn = (householdId: string, groceryIds: readonly string[]) =>
  and(
    isAnyOf(plannedItemGroceries.groceryId, groceryIds, "uuid"),
    inArray(
      plannedItemGroceries.plannedItemId,
      qb
        .select({ id: plannedItems.id })
        .from(plannedItems)
        .where(eq(plannedItems.householdId, householdId))
    )
  );

/** The live shares the household's meals have on these lines. */
const sharesOn = (householdId: string, groceryIds: readonly string[]) =>
  and(allSharesOn(householdId, groceryIds), isNull(plannedItemGroceries.endedBy));

/** One add as it landed on a line, and the meal it is for, if any. */
export interface LandedAdd {
  groceryId: string;
  plannedMeal?: PlannedMealRef | null;
  recipeIngredientId?: string | null;
  /** Its recipe line went before it landed: no meal follows it, its share only says it was added. */
  lineGone?: boolean;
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

/** The meals with a live share on these lines, held as a servings change holds them, by their servings;
 * read under the list's lock, before a grocery is written. */
export async function holdMealsOn(
  tx: DbTransaction,
  householdId: string,
  groceryIds: readonly string[]
): Promise<Map<string, number>> {
  const rows = await tx
    .selectDistinct({ id: plannedItemGroceries.plannedItemId })
    .from(plannedItemGroceries)
    .where(sharesOn(householdId, groceryIds));
  const ids = rows.map((row) => row.id);

  await holdMealRecipes(tx, ids);

  return holdMeals(tx, householdId, ids);
}

export type MealShareRow = typeof plannedItemGroceries.$inferSelect;

export const foodOfMeal = (share: MealShareRow) =>
  JSON.stringify([share.plannedItemId, foodKey(share)]);

export const sharesById = (rows: ReadonlyArray<Pick<MealShareRow, "id">>) =>
  isAnyOf(
    plannedItemGroceries.id,
    rows.map((share) => share.id),
    "uuid"
  );

/** Ended shares leave their amounts on the lines still there, as a part no meal needs. Answers the
 * shares newly marked so. */
export async function keepParts(
  tx: DbTransaction,
  ended: ReadonlyArray<Pick<MealShareRow, "groceryId" | "held" | "mixed">>
): Promise<string[]> {
  const left = ended.flatMap(({ groceryId, held, mixed }) =>
    groceryId && (held !== 0 || mixed) ? [groceryId] : []
  );

  if (left.length === 0) return [];
  const marked = await tx
    .update(plannedItemGroceries)
    .set({ mixed: true })
    .where(
      and(
        isAnyOf(plannedItemGroceries.groceryId, left, "uuid"),
        isNull(plannedItemGroceries.endedBy),
        eq(plannedItemGroceries.mixed, false)
      )
    )
    .returning({ id: plannedItemGroceries.id });

  return marked.map((share) => share.id);
}

/** The live shares of the foods these are of, for the same meals, by the line these are on. */
async function sharesOfFoods(
  tx: DbTransaction,
  of: readonly MealShareRow[]
): Promise<Map<string, MealShareRow[]>> {
  if (of.length === 0) return new Map();
  const lineByFood = new Map(of.map((share) => [foodOfMeal(share), share.groceryId!]));
  const live = await tx
    .select()
    .from(plannedItemGroceries)
    .where(
      and(
        isAnyOf(
          plannedItemGroceries.plannedItemId,
          of.map((share) => share.plannedItemId),
          "uuid"
        ),
        isNull(plannedItemGroceries.endedBy)
      )
    );

  return groupBy(
    live.filter((share) => lineByFood.has(foodOfMeal(share))),
    (share) => lineByFood.get(foodOfMeal(share))!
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
    });

  await keepParts(tx, ended);
}

/** Older than any line: whatever took the gone line's place did so before this add landed. */
const endedShare = () => {
  const id = crypto.randomUUID();

  return { id, endedBy: id, createdAt: new Date(0) };
};

/**
 * Records each add's share of the line it landed on. An add for a meal that is gone, or for none,
 * is followed by nothing, and marks its line as holding more than its meals need. Answers the shares
 * that follow a meal.
 */
export async function recordMealShares(
  tx: DbTransaction,
  householdId: string,
  /** The meals the adds name that exist, by id (`holdMeals`). */
  meals: ReadonlyMap<string, number>,
  adds: readonly LandedAdd[],
  /** The lines that were on the list before these adds merged into them. */
  mergedIds: readonly string[]
): Promise<string[]> {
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
      add.plannedMeal && meals.has(add.plannedMeal.id) && !add.lineGone ? [] : [add.groceryId]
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
  const shares = adds.flatMap(
    ({ plannedMeal, groceryId, recipeIngredientId, lineGone, ...food }) =>
      plannedMeal && meals.has(plannedMeal.id)
        ? [
            {
              // Ended by itself, so nothing revives it: another late add of the food still finds it.
              ...(lineGone && endedShare()),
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

  if (shares.length === 0) return [];
  const made = await tx
    .insert(plannedItemGroceries)
    .values(shares)
    .returning({ id: plannedItemGroceries.id, endedBy: plannedItemGroceries.endedBy });

  return made.flatMap((share) => (share.endedBy ? [] : [share.id]));
}

/** Ends these shares for good: they name themselves from now on, so no Undo of a clear finds them. */
const endForGood = (tx: DbTransaction, shares: SQL | undefined) =>
  tx.update(plannedItemGroceries).set({ endedBy: plannedItemGroceries.id }).where(shares);

/** The shares on these lines that ended before a member deleted or edited the lines. */
const endedSharesOn = (householdId: string, lineIds: readonly string[]) =>
  and(allSharesOn(householdId, lineIds), isNotNull(plannedItemGroceries.endedBy));

/** These lines left the list: a ticked one is bought, an open one ends its food for every meal with a
 * share on it, whatever that holds. Answers the other meals' shares marked `mixed` for it. */
export async function settleRemovedLines(
  tx: DbTransaction,
  householdId: string,
  removed: ReadonlyArray<{ id: string; isDone: boolean }>
): Promise<string[]> {
  const open = removed.flatMap((line) => (line.isDone ? [] : [line.id]));

  if (open.length === 0) return [];
  await endForGood(tx, endedSharesOn(householdId, open));
  const onLines = await tx
    .update(plannedItemGroceries)
    .set({ endedBy: plannedItemGroceries.groceryId })
    .where(sharesOn(householdId, open))
    .returning();
  const elsewhere = await sharesOfFoods(tx, onLines);

  for (const [lineId, rows] of elsewhere) {
    await tx.update(plannedItemGroceries).set({ endedBy: lineId }).where(sharesById(rows));
  }

  return keepParts(tx, [...onLines, ...[...elsewhere.values()].flat()]);
}

/** What this ticked line holds for its meals was bought, and is on no line from now on. */
export async function settleBoughtShares(
  tx: DbTransaction,
  householdId: string,
  lineId: string
): Promise<void> {
  await tx
    .update(plannedItemGroceries)
    .set({ groceryId: null })
    .where(sharesOn(householdId, [lineId]));
}

/** A member edited this line. One that no longer reads as a share's food or unit, or lost its amount,
 * ends that food for the share's meal; a cut below what the others hold is shared out over them. */
export async function settleEditedLine(
  tx: DbTransaction,
  householdId: string,
  line: { id: string; name: string | null; unit: string | null; amount: number | null }
): Promise<void> {
  await endForGood(tx, endedSharesOn(householdId, [line.id]));
  const shares = await tx
    .select()
    .from(plannedItemGroceries)
    .where(sharesOn(householdId, [line.id]))
    .orderBy(asc(plannedItemGroceries.createdAt), asc(plannedItemGroceries.id));
  const ends = ({ name, unit, amount }: MealShareRow) =>
    mergeKey(name) !== mergeKey(line.name) ||
    mergeKey(unit) !== mergeKey(line.unit) ||
    (line.amount === null && amount !== null);
  const rows = [...(await sharesOfFoods(tx, shares.filter(ends))).values()].flat();

  if (rows.length > 0) {
    // Kept, not deleted: groceries were still added for the meal (`listAddedMeals`).
    await endForGood(tx, sharesById(rows));
    await keepParts(tx, rows);
  }
  if (line.amount === null) return;
  const cuts = shareOutCut(
    shares.filter((share) => !ends(share)),
    line.amount
  );

  for (const [id, part] of cuts) {
    await tx.update(plannedItemGroceries).set(part).where(eq(plannedItemGroceries.id, id));
  }
}

/** The catalogue gave this line another name, no member did: its food follows on under that name, with
 * what was bought of it. */
export async function renameShares(
  tx: DbTransaction,
  line: { id: string; householdId: string; name: string | null }
): Promise<void> {
  const foods = await sharesOfFoods(
    tx,
    await tx
      .select()
      .from(plannedItemGroceries)
      .where(sharesOn(line.householdId, [line.id]))
  );
  const rows = [...foods.values()].flat();

  if (rows.length === 0) return;
  await tx.update(plannedItemGroceries).set({ name: line.name }).where(sharesById(rows));
}
