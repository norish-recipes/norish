import { and, asc, eq, isNotNull, isNull, ne, or } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { GroceryDto, GroceryUpdateDto } from "@norish/shared/contracts/dto/groceries";
import type { MealShare } from "@norish/shared/lib/meal-groceries";
import { db, withTransaction } from "@norish/db/drizzle";
import { groceries, plannedItemGroceries, plannedItems } from "@norish/db/schema";
import { followServings } from "@norish/shared/lib/meal-groceries";

import type { CreatedGroceries } from "./groceries";
import type { IngredientRef } from "./ingredient-aliases";
import type { LandedAdd } from "./meal-shares";
import type { IngredientStoreFinder } from "./stores";
import { isAnyOf } from "./array-params";
import { createGroceries, updateGroceries } from "./groceries";
import { lockGroceryList } from "./grocery-list-lock";
import { householdRows } from "./household-rows";
import { holdMealsOn, recordMealShares } from "./meal-shares";
import { ingredientStoreFinder } from "./stores";

/** What a change of a Planned Meal did to the grocery list, for its household to hear. */
export interface FollowedGroceries extends CreatedGroceries {
  changed: GroceryDto[];
  deletedIds: string[];
}

/** The food each share's name resolves to, by share id, for an extra whose line has left the list. */
export type MealFoods = ReadonlyMap<string, IngredientRef | null>;

/** The names the household's meals have shares under, to resolve as an added grocery's is. */
export async function listMealShareNames(
  householdId: string,
  mealIds: readonly string[]
): Promise<Array<{ id: string; name: string | null; recipeIngredientId: string | null }>> {
  if (mealIds.length === 0) return [];

  return db
    .select({
      id: plannedItemGroceries.id,
      name: plannedItemGroceries.name,
      recipeIngredientId: plannedItemGroceries.recipeIngredientId,
    })
    .from(plannedItemGroceries)
    .innerJoin(plannedItems, eq(plannedItemGroceries.plannedItemId, plannedItems.id))
    .where(
      and(
        eq(plannedItems.householdId, householdId),
        isAnyOf(plannedItems.id, mealIds, "uuid"),
        isNotNull(plannedItemGroceries.amount),
        isNull(plannedItemGroceries.endedBy)
      )
    );
}

/**
 * Brings the household's groceries in step with a meal now at `servings`, 0 once it is deleted; null
 * where none change. The caller holds the grocery list, then the meal's recipes (`holdMealRecipes`).
 */
export async function followMealTx(
  tx: DbTransaction,
  householdId: string,
  plannedItemId: string,
  servings: number,
  /** Who changed the meal, and so adds what it needs extra. */
  userId: string | null,
  foods: MealFoods = new Map(),
  findStore: IngredientStoreFinder = ingredientStoreFinder(householdId, tx)
): Promise<FollowedGroceries | null> {
  const shares = await tx
    .select()
    .from(plannedItemGroceries)
    .where(
      and(
        eq(plannedItemGroceries.plannedItemId, plannedItemId),
        isNull(plannedItemGroceries.endedBy)
      )
    )
    .orderBy(asc(plannedItemGroceries.createdAt), asc(plannedItemGroceries.id));

  if (shares.length === 0) return null;
  const lineIds = [...new Set(shares.flatMap((share) => share.groceryId ?? []))];
  const lines = await tx
    .select({
      id: groceries.id,
      amount: groceries.amount,
      isDone: groceries.isDone,
      ingredientAliasId: groceries.ingredientAliasId,
      ingredientId: groceries.ingredientId,
    })
    .from(groceries)
    .where(householdRows(groceries, householdId, lineIds));
  const others = await tx
    .selectDistinct({ groceryId: plannedItemGroceries.groceryId })
    .from(plannedItemGroceries)
    .where(
      and(
        isAnyOf(plannedItemGroceries.groceryId, lineIds, "uuid"),
        ne(plannedItemGroceries.plannedItemId, plannedItemId),
        isNull(plannedItemGroceries.endedBy),
        // Another meal that needs nothing of a line doesn't keep it.
        or(ne(plannedItemGroceries.held, 0), eq(plannedItemGroceries.mixed, true))
      )
    );
  const shared = new Set([
    ...others.map((share) => share.groceryId),
    ...shares.flatMap((share) => (share.mixed ? [share.groceryId] : [])),
  ]);
  const { changed, gone, added, held } = followServings(
    shares,
    lines.map((line) => ({
      id: line.id,
      amount: line.amount === null ? null : Number(line.amount),
      isDone: line.isDone,
      shared: shared.has(line.id),
    })),
    servings
  );

  // A deleted meal's shares go with it.
  if (servings > 0) {
    for (const share of shares) {
      const amount = held.get(share.id);

      if (amount === undefined) continue;
      await tx
        .update(plannedItemGroceries)
        .set({ held: amount })
        .where(eq(plannedItemGroceries.id, share.id));
    }
  }
  if (changed.length + gone.length + added.length === 0) return null;

  const updated = changed.length > 0 ? await updateGroceries(changed, householdId, tx) : [];

  // Not a member's deletion, so the food isn't ended: a later rise asks for the food again.
  if (gone.length > 0) {
    await tx.delete(groceries).where(householdRows(groceries, householdId, gone));
  }
  const made =
    userId && added.length > 0
      ? await addExtras(
          tx,
          householdId,
          plannedItemId,
          servings,
          userId,
          added,
          lines,
          foods,
          findStore
        )
      : { created: [], shifted: [] };

  return { changed: updated, deletedIds: gone, ...made };
}

/** The new open lines a meal needs beside its ticked ones, each filed as any added grocery is. */
async function addExtras(
  tx: DbTransaction,
  householdId: string,
  plannedItemId: string,
  servings: number,
  userId: string,
  added: ReadonlyArray<{ share: MealShare; amount: number }>,
  lines: ReadonlyArray<{
    id: string;
    ingredientAliasId: string | null;
    ingredientId: string | null;
  }>,
  foods: MealFoods,
  findStore: IngredientStoreFinder
): Promise<CreatedGroceries> {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const extras: Array<{
    share: MealShare;
    amount: number;
    food: { ingredientAliasId: string | null; ingredientId: string | null };
    storeId: string | null;
  }> = [];

  for (const { share, amount } of added) {
    // The line it adds to says its food; once that is cleared, its name does.
    const line = share.groceryId ? lineById.get(share.groceryId) : undefined;
    const resolved = foods.get(share.id);
    const food = {
      ingredientAliasId: line ? line.ingredientAliasId : (resolved?.aliasId ?? null),
      ingredientId: line ? line.ingredientId : (resolved?.ingredientId ?? null),
    };
    const preference = share.name
      ? await findStore({ id: food.ingredientId, name: share.name })
      : null;

    extras.push({ share, amount, food, storeId: preference?.storeId ?? null });
  }
  const rows = extras.map((extra) => ({ ...extra, id: crypto.randomUUID() }));
  const made = await createGroceries(
    rows.map(({ id, share, amount, food, storeId }) => ({
      id,
      groceries: {
        householdId,
        userId,
        name: share.name,
        ...food,
        unit: share.unit,
        amount,
        isDone: false,
        recipeIngredientId: share.recipeIngredientId,
        recurringGroceryId: null,
        storeId,
      },
    })),
    householdId,
    tx
  );

  await tx.insert(plannedItemGroceries).values(
    rows.map(({ id, share, amount }) => ({
      plannedItemId,
      groceryId: id,
      recipeIngredientId: share.recipeIngredientId,
      name: share.name,
      unit: share.unit,
      amount: 0,
      servings,
      held: amount,
    }))
  );

  return made;
}

/**
 * Records what each add is for (`recordMealShares`), then brings to its servings of now each meal
 * whose servings the adding device didn't know, so an add that lands late ends up like any other.
 */
export async function landMealAdds(
  tx: DbTransaction,
  householdId: string,
  userId: string,
  {
    meals,
    adds,
    mergedIds,
    foods,
    findStore,
  }: {
    meals: ReadonlyMap<string, number>;
    adds: readonly LandedAdd[];
    mergedIds: readonly string[];
    foods: MealFoods;
    findStore: IngredientStoreFinder;
  }
): Promise<{
  followed: FollowedGroceries[];
  shareIds: string[];
  /** What each line holds for these shares: what the add's Undo takes off it. */
  put: Array<{ id: string; amount: number }>;
}> {
  const shareIds = await recordMealShares(tx, householdId, meals, adds, mergedIds);
  const followed: FollowedGroceries[] = [];

  for (const [id, servings] of meals) {
    const isLate = ({ plannedMeal: meal, lineGone }: LandedAdd) =>
      !lineGone && meal?.id === id && meal.mealServings !== servings;

    if (!adds.some(isLate)) continue;
    const change = await followMealTx(tx, householdId, id, servings, userId, foods, findStore);

    if (change) followed.push(change);
  }
  if (shareIds.length === 0) return { followed, shareIds, put: [] };
  const shares = await tx
    .select({ groceryId: plannedItemGroceries.groceryId, held: plannedItemGroceries.held })
    .from(plannedItemGroceries)
    .where(isAnyOf(plannedItemGroceries.id, shareIds, "uuid"));
  const put = new Map<string, number>();

  for (const { groceryId, held } of shares) {
    if (groceryId) put.set(groceryId, (put.get(groceryId) ?? 0) + held);
  }

  return { followed, shareIds, put: [...put].map(([id, amount]) => ({ id, amount })) };
}

/**
 * Brings the meals of lines unticked, or back from a clear, just now to their servings of now: until
 * then a line stayed as it was, whatever those became. The meals are held before that write.
 */
export async function followMeals(
  tx: DbTransaction,
  householdId: string,
  meals: ReadonlyMap<string, number>
): Promise<FollowedGroceries[]> {
  const followed: FollowedGroceries[] = [];

  for (const [id, servings] of meals) {
    // Nobody to add as: with this line open, a meal needs no new one for its food.
    const change = await followMealTx(tx, householdId, id, servings, null);

    if (change) followed.push(change);
  }

  return followed;
}

/** Unticks the household's groceries at their versions, and brings their meals' groceries in step. */
export async function untickGroceries(
  lines: GroceryUpdateDto[],
  householdId: string
): Promise<{ unticked: GroceryDto[]; followed: FollowedGroceries[] }> {
  return withTransaction(async (tx) => {
    await lockGroceryList(tx, householdId);
    const meals = await holdMealsOn(
      tx,
      householdId,
      lines.map((line) => line.id)
    );
    const unticked = await updateGroceries(lines, householdId, tx);

    return {
      unticked,
      followed: unticked.length > 0 ? await followMeals(tx, householdId, meals) : [],
    };
  });
}
