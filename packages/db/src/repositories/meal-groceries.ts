import { and, asc, eq, ne } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { GroceryDto } from "@norish/shared/contracts/dto/groceries";
import type { MealShare } from "@norish/shared/lib/meal-groceries";
import { groceries, plannedItemGroceries } from "@norish/db/schema";
import { followServings } from "@norish/shared/lib/meal-groceries";
import { ingredientAliasFold } from "@norish/shared/lib/spelling-keys";

import type { CreatedGroceries } from "./groceries";
import { isAnyOf } from "./array-params";
import { createGroceries, updateGroceries } from "./groceries";
import { householdRows } from "./household-rows";
import { findIngredientAliasesByFolds } from "./ingredient-aliases";
import { findBestIngredientStorePreference } from "./stores";

/** What a change of a Planned Meal did to the grocery list, for its household to hear. */
export interface FollowedGroceries extends CreatedGroceries {
  changed: GroceryDto[];
  deletedIds: string[];
}

/**
 * Brings the household's groceries in step with a meal now at `servings`, 0 once it is deleted; null
 * where none change. The caller holds the household's plan, then its grocery list.
 */
export async function followMealTx(
  tx: DbTransaction,
  householdId: string,
  plannedItemId: string,
  servings: number,
  /** Who changed the meal, and so adds what it needs extra. */
  userId: string | null
): Promise<FollowedGroceries | null> {
  const shares = await tx
    .select()
    .from(plannedItemGroceries)
    .where(eq(plannedItemGroceries.plannedItemId, plannedItemId))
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
        eq(plannedItemGroceries.off, false)
      )
    );
  const shared = new Set([
    ...others.map((share) => share.groceryId),
    ...shares.flatMap((share) => (share.mixed && !share.off ? [share.groceryId] : [])),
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
    for (const [id, amount] of held) {
      await tx
        .update(plannedItemGroceries)
        .set({ held: amount, heldServings: servings })
        .where(eq(plannedItemGroceries.id, id));
    }
  }
  if (changed.length + gone.length + added.length === 0) return null;

  const updated = changed.length > 0 ? await updateGroceries(changed, householdId, tx) : [];

  // Not a member's deletion: the shares hold nothing now, so a later rise asks for the food again.
  if (gone.length > 0) {
    await tx.delete(groceries).where(householdRows(groceries, householdId, gone));
  }
  const made =
    userId && added.length > 0
      ? await addExtras(tx, householdId, plannedItemId, servings, userId, added, lines)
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
  }>
): Promise<CreatedGroceries> {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const foldOf = ({ name }: MealShare) => ingredientAliasFold(name ?? "");
  // The line it adds to says its food; once that is cleared, the food its name is a spelling of.
  const spelled = new Map(
    (
      await findIngredientAliasesByFolds(
        householdId,
        added.map(({ share }) => foldOf(share)),
        tx
      )
    ).map((row) => [row.fold, row])
  );
  const extras: Array<{
    share: MealShare;
    amount: number;
    food: { ingredientAliasId: string | null; ingredientId: string | null };
    storeId: string | null;
  }> = [];

  for (const { share, amount } of added) {
    const line = share.groceryId ? lineById.get(share.groceryId) : undefined;
    const spelling = spelled.get(foldOf(share));
    const food = line
      ? { ingredientAliasId: line.ingredientAliasId, ingredientId: line.ingredientId }
      : {
          ingredientAliasId: spelling?.aliasId ?? null,
          ingredientId: spelling?.ingredientId ?? null,
        };
    const match = share.name
      ? await findBestIngredientStorePreference(
          householdId,
          { id: food.ingredientId, name: share.name },
          tx
        )
      : null;

    extras.push({ share, amount, food, storeId: match?.preference.storeId ?? null });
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
      heldServings: servings,
    }))
  );

  return made;
}
