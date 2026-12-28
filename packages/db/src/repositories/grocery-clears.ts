/** The Undo of a clear: its groceries back as they were, and their meals following them again. */
import { eq, lte } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { ClearedGrocery } from "@norish/db/schema";
import type { GroceryDto } from "@norish/shared/contracts";
import { db, withTransaction } from "@norish/db/drizzle";
import {
  archivedGroceries,
  groceries,
  groceryClears,
  ingredientAliases,
  recipeIngredients,
  recurringGroceries,
  stores,
  users,
} from "@norish/db/schema";

import type { FollowedGroceries } from "./meal-groceries";
import { isAnyOf } from "./array-params";
import { listGroceriesByHousehold } from "./groceries";
import { endedMealIds, restoreEndedShares } from "./grocery-clear-shares";
import { ForeignHouseholdReferenceError, ownRowIds } from "./household-rows";
import { followMeals } from "./meal-groceries";
import { holdMeals } from "./meal-shares";
import { lockPlanAndGroceries } from "./planned-items";

const idsIn = (ids: ReadonlyArray<string | null>) => ids.filter((id) => id !== null);

/** The lines as rows to insert, without what has gone since; a new version, so older writes lose. */
async function insertable(tx: DbTransaction, householdId: string, lines: ClearedGrocery[]) {
  const ownStores = await ownRowIds(
    stores,
    householdId,
    lines.map((line) => line.storeId),
    tx
  );
  const ownRepeats = await ownRowIds(
    recurringGroceries,
    householdId,
    lines.map((line) => line.recurringGroceryId),
    tx
  );
  const idsOf = async (
    table: typeof recipeIngredients | typeof users,
    ids: string[],
    type: "uuid" | "text"
  ) => {
    const rows = await tx
      .select({ id: table.id })
      .from(table)
      .where(isAnyOf(table.id, ids, type))
      .for("key share");

    return new Set(rows.map((row) => row.id));
  };
  const adders = await idsOf(users, idsIn(lines.map((line) => line.userId)), "text");
  const recipeLines = await idsOf(
    recipeIngredients,
    idsIn(lines.map((line) => line.recipeIngredientId)),
    "uuid"
  );
  const aliases = await tx
    .select({ id: ingredientAliases.id, ingredientId: ingredientAliases.ingredientId })
    .from(ingredientAliases)
    .where(
      isAnyOf(ingredientAliases.id, idsIn(lines.map((line) => line.ingredientAliasId)), "uuid")
    );
  const foodOf = new Map(aliases.map((alias) => [alias.id, alias.ingredientId]));
  const left = (id: string | null, among: ReadonlySet<string>) => (id && among.has(id) ? id : null);

  return lines.map((line) => {
    const ingredientId = (line.ingredientAliasId && foodOf.get(line.ingredientAliasId)) || null;

    return {
      ...line,
      householdId,
      userId: left(line.userId, adders),
      storeId: left(line.storeId, ownStores),
      recurringGroceryId: left(line.recurringGroceryId, ownRepeats),
      recipeIngredientId: left(line.recipeIngredientId, recipeLines),
      ingredientAliasId: ingredientId && line.ingredientAliasId,
      ingredientId,
      createdAt: new Date(line.createdAt),
      updatedAt: new Date(line.updatedAt),
      version: line.version + 1,
    };
  });
}

/** Takes back a clear, once; another household's is refused. `changed` holds the open lines beside the
 * created ones too; `restored` the clear's lines on the list, also where an earlier Undo made them. */
export async function undoGroceryClear(
  householdId: string,
  clearId: string
): Promise<FollowedGroceries & { restored: GroceryDto[] }> {
  return withTransaction(async (tx) => {
    // Before the clear is read: another Undo of it, or a move of its household, waits.
    await lockPlanAndGroceries(tx, householdId, []);
    const [clear] = await tx.select().from(groceryClears).where(eq(groceryClears.id, clearId));
    const nothing = { restored: [], created: [], changed: [], deletedIds: [], shifted: [] };

    if (!clear) return nothing;
    if (clear.householdId !== householdId) throw new ForeignHouseholdReferenceError();
    const { lines, archivedIds } = clear.undo;
    const ids = new Set(lines.map((line) => line.id));
    const linesOnList = (list: GroceryDto[]) => list.filter((line) => ids.has(line.id));

    if (clear.undo.undone) {
      const list = await listGroceriesByHousehold(householdId, undefined, tx);

      return { ...nothing, restored: linesOnList(list) };
    }
    await tx
      .update(groceryClears)
      .set({ undo: { ...clear.undo, undone: true } })
      .where(eq(groceryClears.id, clearId));
    const mealIds = await endedMealIds(tx, householdId, [...ids]);

    await lockPlanAndGroceries(
      tx,
      householdId,
      mealIds,
      idsIn(lines.map((line) => line.recipeIngredientId))
    );
    const meals = await holdMeals(tx, householdId, mealIds);

    await tx
      .insert(groceries)
      .values(await insertable(tx, householdId, lines))
      .onConflictDoNothing();
    await tx.delete(archivedGroceries).where(isAnyOf(archivedGroceries.id, archivedIds, "uuid"));
    const again = await restoreEndedShares(tx, [...ids], clear.undo);
    const followed = await followMeals(
      tx,
      householdId,
      new Map([...meals].filter(([id]) => again.has(id)))
    );
    const list = await listGroceriesByHousehold(householdId, undefined, tx);
    const created = linesOnList(list);
    const changedIds = new Set(followed.flatMap((change) => change.changed.map(({ id }) => id)));
    const storesOfOpen = new Set(created.flatMap((line) => (line.isDone ? [] : [line.storeId])));

    return {
      restored: created,
      created,
      changed: list.filter(
        (line) =>
          !ids.has(line.id) &&
          (changedIds.has(line.id) || (!line.isDone && storesOfOpen.has(line.storeId)))
      ),
      deletedIds: followed.flatMap((change) => change.deletedIds),
      shifted: [],
    };
  });
}

/** The nightly cleanup: clears nobody undid from before then. */
export async function deleteGroceryClearsBefore(before: Date): Promise<void> {
  await db.delete(groceryClears).where(lte(groceryClears.createdAt, before));
}
