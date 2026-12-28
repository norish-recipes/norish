/** Joining from a household of one merges it into the joined household (ADR-0041): everything it
 * holds moves, in the join's transaction, before the emptied household is deleted. */
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";

import type { DbTransaction } from "@norish/db/drizzle";
import {
  archivedGroceries,
  groceries,
  groceryClears,
  householdBarcodes,
  ingredientNutritionCorrections,
  ingredientStorePreferences,
  pantryIngredients,
  plannedItems,
  recurringGroceries,
  stores,
} from "@norish/db/schema";

import { mergeHouseholdCatalogueTx } from "./household-catalogue";
import { mergeHouseholdEntriesTx } from "./list-entries";
import { movePantryRowsByConditionTx } from "./pantry";

const qb = new QueryBuilder();

/** Moved as they are: groceries, Archived Groceries, clears to undo and plans; Stores too, with their aisles, products and links. */
const MOVED_WHOLE = [
  groceries,
  archivedGroceries,
  groceryClears,
  recurringGroceries,
  plannedItems,
] as const;

/** One per household and food: where both hold one, the joined household's stays, as its members
 * set it and see it; the joiner's goes. */
const ONE_PER_FOOD = [ingredientNutritionCorrections, ingredientStorePreferences] as const;

/** Moves the household-owned rows of `from` into `into`; Pantry entries fold by date and unit. */
export async function mergeHouseholdRowsTx(
  tx: DbTransaction,
  from: string,
  into: string
): Promise<void> {
  await movePantryRowsByConditionTx(tx, eq(pantryIngredients.householdId, from), (row) => ({
    householdId: into,
    ingredientId: row.ingredientId,
  }));

  for (const table of ONE_PER_FOOD) {
    // The inner `table` is the joined household's rows.
    await tx
      .delete(table)
      .where(
        and(
          eq(table.householdId, from),
          inArray(
            table.ingredientId,
            qb.select({ id: table.ingredientId }).from(table).where(eq(table.householdId, into))
          )
        )
      );
    await tx.update(table).set({ householdId: into }).where(eq(table.householdId, from));
  }
  // A code both taught keeps the joined household's answer.
  await tx
    .delete(householdBarcodes)
    .where(
      and(
        eq(householdBarcodes.householdId, from),
        inArray(
          householdBarcodes.code,
          qb
            .select({ code: householdBarcodes.code })
            .from(householdBarcodes)
            .where(eq(householdBarcodes.householdId, into))
        )
      )
    );
  await tx
    .update(householdBarcodes)
    .set({ householdId: into })
    .where(eq(householdBarcodes.householdId, from));
  // Both sets of Stores are kept, the joiner's after the household's.
  const last = qb
    .select({ order: max(stores.sortOrder) })
    .from(stores)
    .where(eq(stores.householdId, into));

  await tx
    .update(stores)
    .set({ householdId: into, sortOrder: sql`${stores.sortOrder} + coalesce((${last}), -1) + 1` })
    .where(eq(stores.householdId, from));
  for (const table of MOVED_WHOLE) {
    await tx.update(table).set({ householdId: into }).where(eq(table.householdId, from));
  }
}

/** Merges a household of one into `into` after its member moved: lists, then the catalogue, then
 * the rows naming its foods, so a Pantry duplicate is found on the food it ends on. */
export async function mergeHouseholdTx(
  tx: DbTransaction,
  from: string,
  into: string
): Promise<void> {
  await mergeHouseholdEntriesTx(tx, from, into);
  await mergeHouseholdCatalogueTx(tx, from, into);
  await mergeHouseholdRowsTx(tx, from, into);
}
