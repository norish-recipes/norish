import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { DbTransaction } from "@norish/db/drizzle";
import type { IngredientRef } from "@norish/db/repositories/ingredient-aliases";
import type { NamingRow, NamingRows } from "@norish/db/repositories/ingredient-cleanup";
import type { ParkedLinkRow } from "@norish/db/schema";
import type { ShareCopy } from "@norish/shared/lib/recipe-nutrition";
import { db } from "@norish/db/drizzle";
import {
  accounts,
  aisleLinks,
  aisles,
  groceries,
  ingredients,
  ingredientStorePreferences,
  pantryIngredients,
  parkedNameKeyedLinks,
  recipeImages,
  recipeIngredientFoods,
  recipeIngredients,
  recipeNutritionEstimates,
  recipes,
  recurringGroceries,
  storeProductLinks,
  storeProducts,
  stores,
  users,
} from "@norish/db/schema";
import { entryFold } from "@norish/shared/lib/fold-name";
import { sharesCopied } from "@norish/shared/lib/recipe-nutrition";

import { assertOwnReferences } from "./household-rows";
import {
  findFoldedTwinTx,
  householdTwinFoldsTx,
  LIST_KINDS,
  listPendingFoldEntries,
  lockEntryFoldsTx,
  mergeEntryTx,
  setEntryFoldTx,
  takeOverHouseholdTwinsTx,
} from "./list-entries";
import { lockPantryWriteTx, movePantryRowsTx, readPantryMoveRowsTx } from "./pantry";

/** What the boot upgrades from older releases (startup/upgrades) read and write. */

export async function listGalleryImages(): Promise<
  Array<{ id: string; recipeId: string; image: string }>
> {
  return await db
    .select({ id: recipeImages.id, recipeId: recipeImages.recipeId, image: recipeImages.image })
    .from(recipeImages);
}

export async function updateGalleryImageUrl(imageId: string, image: string): Promise<void> {
  await db.update(recipeImages).set({ image }).where(eq(recipeImages.id, imageId));
}

/** Clears the sign-in providers' tokens older releases stored; returns how many accounts held some. */
export async function clearStoredOAuthTokens(): Promise<number> {
  const cleared = await db
    .update(accounts)
    .set({ accessToken: null, refreshToken: null, idToken: null })
    .where(
      or(
        isNotNull(accounts.accessToken),
        isNotNull(accounts.refreshToken),
        isNotNull(accounts.idToken)
      )
    )
    .returning({ id: accounts.id });

  return cleared.length;
}

/** Recipes with a picture and no Dish Colour. */
export async function listRecipeIdsWithoutDishColor(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: recipes.id })
    .from(recipes)
    .innerJoin(recipeImages, eq(recipeImages.recipeId, recipes.id))
    .where(isNull(recipes.dishColor));

  return rows.map((row) => row.id);
}

/** Recipe lines naming no food, after `afterId`: from before 0.25, or naming none today. */
export async function listLinesWithoutFood(
  limit: number,
  afterId: string | null
): Promise<NamingRows["lines"]> {
  return await db
    .select({
      id: recipeIngredients.id,
      name: recipeIngredients.name,
      amount: recipeIngredients.amount,
      householdId: recipes.householdId,
    })
    .from(recipeIngredients)
    .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
    .leftJoin(
      recipeIngredientFoods,
      eq(recipeIngredientFoods.recipeIngredientId, recipeIngredients.id)
    )
    .where(
      and(
        isNull(recipeIngredientFoods.recipeIngredientId),
        afterId ? gt(recipeIngredients.id, afterId) : undefined
      )
    )
    .orderBy(asc(recipeIngredients.id))
    .limit(limit);
}

/** Named groceries without a spelling, after `afterId`. */
export async function listGroceriesWithoutFood(
  limit: number,
  afterId: string | null
): Promise<NamingRow[]> {
  return await db
    .select({ id: groceries.id, name: groceries.name, householdId: groceries.householdId })
    .from(groceries)
    .where(
      and(
        isNull(groceries.ingredientAliasId),
        sql`trim(coalesce(${groceries.name}, '')) <> ''`,
        afterId ? gt(groceries.id, afterId) : undefined
      )
    )
    .orderBy(asc(groceries.id))
    .limit(limit);
}

export async function listRecurringGroceriesWithoutFood(
  limit: number,
  afterId: string | null
): Promise<NamingRow[]> {
  return await db
    .select({
      id: recurringGroceries.id,
      name: recurringGroceries.name,
      householdId: recurringGroceries.householdId,
    })
    .from(recurringGroceries)
    .where(
      and(
        isNull(recurringGroceries.ingredientAliasId),
        afterId ? gt(recurringGroceries.id, afterId) : undefined
      )
    )
    .orderBy(asc(recurringGroceries.id))
    .limit(limit);
}

/** Pantry Ingredients from before 0.25, with their old Ingredient's name and their household. */
export async function listPantryIngredientsWithoutSpelling(): Promise<
  Array<{ id: string; name: string; householdId: string }>
> {
  return await db
    .select({
      id: pantryIngredients.id,
      name: ingredients.name,
      householdId: pantryIngredients.householdId,
    })
    .from(pantryIngredients)
    .innerJoin(ingredients, eq(ingredients.id, pantryIngredients.ingredientId))
    .where(isNull(pantryIngredients.ingredientAliasId));
}

const PANTRY_UPGRADE_MOVED = Symbol("pantry-upgrade-moved");
const PANTRY_UPGRADE_ATTEMPTS = 5;

/**
 * Point a Pantry Ingredient at its food, folding it into any entries the household already holds
 * for that food (ADR-0036).
 */
export async function setPantryIngredientFood(id: string, food: IngredientRef): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const result = await db.transaction(async (tx) => {
      const [initial] = await tx
        .select({
          householdId: pantryIngredients.householdId,
          ingredientId: pantryIngredients.ingredientId,
        })
        .from(pantryIngredients)
        .where(and(eq(pantryIngredients.id, id), isNull(pantryIngredients.ingredientAliasId)));

      if (!initial) return "done";

      await lockPantryWriteTx(tx, initial.householdId, [initial.ingredientId, food.ingredientId]);

      const rows = await readPantryMoveRowsTx(
        tx,
        and(eq(pantryIngredients.id, id), isNull(pantryIngredients.ingredientAliasId))
      );

      if (rows.length === 0) return "done";
      if (
        rows[0]!.householdId !== initial.householdId ||
        rows[0]!.ingredientId !== initial.ingredientId
      ) {
        return PANTRY_UPGRADE_MOVED;
      }

      await assertOwnReferences(
        rows[0]!.householdId,
        { ingredientIds: [food.ingredientId], ingredientAliasIds: [food.aliasId] },
        tx
      );
      await movePantryRowsTx(tx, rows, (row) => ({
        householdId: row.householdId,
        ingredientId: food.ingredientId,
        ingredientAliasId: food.aliasId,
      }));

      return "done";
    });

    if (result !== PANTRY_UPGRADE_MOVED) return;
    if (attempt >= PANTRY_UPGRADE_ATTEMPTS) {
      throw new Error("Pantry entry kept moving while upgrading");
    }
  }
}

/** Every grocery and recurring grocery name with the Ingredient it names, by household. */
export async function listGroceryNamesWithFood(): Promise<
  Array<{ householdId: string; name: string; ingredientId: string }>
> {
  const rows = await db
    .selectDistinct({
      householdId: groceries.householdId,
      name: groceries.name,
      ingredientId: groceries.ingredientId,
    })
    .from(groceries)
    .where(and(isNotNull(groceries.name), isNotNull(groceries.ingredientId)))
    .union(
      db
        .selectDistinct({
          householdId: recurringGroceries.householdId,
          name: recurringGroceries.name,
          ingredientId: recurringGroceries.ingredientId,
        })
        .from(recurringGroceries)
        .where(isNotNull(recurringGroceries.ingredientId))
    );

  return rows.flatMap(({ householdId, name, ingredientId }) =>
    name && ingredientId ? [{ householdId, name, ingredientId }] : []
  );
}

export interface ParkedLink {
  id: string;
  kind: "aisle" | "product" | "preference";
  link: ParkedLinkRow;
  /** Its Store's household, which resolves its name; null where the Store went. */
  householdId: string | null;
  /** The account a preference names, null where it is gone: then it was added by no one. */
  addedBy: string | null;
}

/** The parked links, newest first: the newest wins where two land on one food. */
export async function listParkedLinks(): Promise<ParkedLink[]> {
  return await db
    .select({
      id: parkedNameKeyedLinks.id,
      kind: parkedNameKeyedLinks.kind,
      link: parkedNameKeyedLinks.link,
      householdId: stores.householdId,
      addedBy: users.id,
    })
    .from(parkedNameKeyedLinks)
    .leftJoin(stores, eq(stores.id, sql`(${parkedNameKeyedLinks.link}->>'store_id')::uuid`))
    .leftJoin(users, eq(users.id, sql`${parkedNameKeyedLinks.link}->>'user_id'`))
    .orderBy(desc(sql`${parkedNameKeyedLinks.link}->>'updated_at'`));
}

/** What became of a parked link: put back, dropped, or dropped because its aisle or product went. */
type Unparked = "restored" | "dropped" | "target-gone";

/**
 * Put a parked link back keyed by its food, unless its Store (or member) holds a newer one for that
 * food; a link naming no food (null) or a gone aisle or product is not put back. It leaves the parking.
 */
export async function unparkLink(
  parked: ParkedLink,
  ingredientId: string | null
): Promise<Unparked> {
  const { id, kind, link } = parked;

  return await db.transaction(async (tx) => {
    await tx.delete(parkedNameKeyedLinks).where(eq(parkedNameKeyedLinks.id, id));
    if (!ingredientId) return "dropped";

    const row = {
      id,
      storeId: link.store_id,
      ingredientId,
      createdAt: new Date(link.created_at),
      updatedAt: new Date(link.updated_at),
    };
    let put: Array<{ id: string }> = [];

    if (kind === "aisle" && link.aisle_id) {
      const [aisle] = await tx
        .select({ id: aisles.id })
        .from(aisles)
        .where(eq(aisles.id, link.aisle_id));

      if (!aisle) return "target-gone";
      put = await tx
        .insert(aisleLinks)
        .values({ ...row, aisleId: link.aisle_id })
        .onConflictDoNothing()
        .returning({ id: aisleLinks.id });
    } else if (kind === "product") {
      if (link.store_product_id) {
        const [product] = await tx
          .select({ id: storeProducts.id })
          .from(storeProducts)
          .where(eq(storeProducts.id, link.store_product_id));

        if (!product) return "target-gone";
      }
      put = await tx
        .insert(storeProductLinks)
        .values({
          ...row,
          storeProductId: link.store_product_id ?? null,
          triedAt: link.tried_at ? new Date(link.tried_at) : null,
          suggestion: link.suggestion ?? null,
        })
        .onConflictDoNothing()
        .returning({ id: storeProductLinks.id });
    } else if (kind === "preference" && parked.householdId) {
      put = await tx
        .insert(ingredientStorePreferences)
        .values({ ...row, householdId: parked.householdId, userId: parked.addedBy })
        .onConflictDoNothing()
        .returning({ id: ingredientStorePreferences.id });
    }

    return put.length > 0 ? "restored" : "dropped";
  });
}

/** Folds the Tag, Cuisine and Category names migration 0092 could not fold exactly: fold-alike
 * entries of one list merge, then a household entry folding like an instance entry merges into it. */
export async function foldPendingListEntries(): Promise<number> {
  let folded = 0;

  for (const kind of LIST_KINDS) {
    folded += await db.transaction(async (tx) => {
      const pending = await listPendingFoldEntries(kind, tx);

      // The twins' folds with the pending ones, in one call: none is taken out of order later.
      await lockEntryFoldsTx(tx, kind, [
        ...pending.map((entry) => entryFold(entry.name)),
        ...(await householdTwinFoldsTx(tx, kind)),
      ]);

      for (const entry of pending) {
        const fold = entryFold(entry.name);
        const twin = await findFoldedTwinTx(tx, kind, entry.householdId, fold, entry.id);

        if (twin?.older) {
          await mergeEntryTx(tx, kind, [entry.id], twin.id);
          continue;
        }
        if (twin) await mergeEntryTx(tx, kind, [twin.id], entry.id);
        await setEntryFoldTx(tx, kind, entry.id, fold);
      }

      return pending.length + (await takeOverHouseholdTwinsTx(tx, kind));
    });
  }

  return folded;
}

/** A recipe line as the 0.28 line upgrade reads it, with its recipe's household. */
export interface StoredRecipeLine {
  id: string;
  recipeId: string;
  householdId: string;
  name: string;
  amount: string | null;
  amountMax: string | null;
  unit: string | null;
}

const storedLineColumns = {
  id: recipeIngredients.id,
  recipeId: recipeIngredients.recipeId,
  householdId: recipes.householdId,
  name: recipeIngredients.name,
  amount: recipeIngredients.amount,
  amountMax: recipeIngredients.amountMax,
  unit: recipeIngredients.unit,
};

/** Another of a recipe's lines, read beside the one listed. */
const unitLine = alias(recipeIngredients, "unit_line");

/** Up to `limit` recipe lines after `after`, by recipe and then line, so a recipe's lines come
 * together; with `unitsIn`, only recipes with a line whose unit is one of them, in any case. */
export async function listRecipeLinesAfter(
  after: { recipeId: string; id: string } | null,
  limit: number,
  unitsIn?: readonly string[]
): Promise<StoredRecipeLine[]> {
  if (unitsIn?.length === 0) return [];

  return await db
    .select(storedLineColumns)
    .from(recipeIngredients)
    .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
    .where(
      and(
        after
          ? or(
              gt(recipeIngredients.recipeId, after.recipeId),
              and(
                eq(recipeIngredients.recipeId, after.recipeId),
                gt(recipeIngredients.id, after.id)
              )
            )
          : undefined,
        unitsIn
          ? inArray(
              recipeIngredients.recipeId,
              db
                .select({ recipeId: unitLine.recipeId })
                .from(unitLine)
                .where(or(...unitsIn.map((unit) => ilike(unitLine.unit, unit))))
            )
          : undefined
      )
    )
    .orderBy(asc(recipeIngredients.recipeId), asc(recipeIngredients.id))
    .limit(limit);
}

/** Every line of one recipe, for a recipe with more lines than a batch holds. */
export async function listRecipeLinesOf(recipeId: string): Promise<StoredRecipeLine[]> {
  return await db
    .select(storedLineColumns)
    .from(recipeIngredients)
    .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
    .where(eq(recipeIngredients.recipeId, recipeId))
    .orderBy(asc(recipeIngredients.id));
}

/** A line's new text, written only while the row still holds `before`; `shares` copies its AI
 * nutrition shares from the keys it had to the keys it has now. */
export interface UpgradedRecipeLine {
  before: StoredRecipeLine;
  name: string;
  unit: string | null;
  amountMax: string | null;
  shares: ShareCopy;
}

/** Per recipe, the share copies of its rewritten lines and the keys its other lines still hold. */
export type RecipeShareCopies = ReadonlyMap<
  string,
  { copies: readonly ShareCopy[]; held: ReadonlySet<string> }
>;

/** The value a column holds, null included. */
const holds = (column: AnyPgColumn, value: string | null) =>
  value === null ? isNull(column) : eq(column, value);

/**
 * Write each line's name, unit and upper amount where the row still holds what was read, raise each
 * written recipe's version once, and copy its lines' AI shares (`sharesCopied`). Answers the ids written.
 */
export async function writeUpgradedRecipeLines(
  lines: readonly UpgradedRecipeLine[],
  held: ReadonlyMap<string, ReadonlySet<string>>
): Promise<string[]> {
  if (lines.length === 0) return [];

  return await db.transaction(async (tx) => {
    const written: UpgradedRecipeLine[] = [];
    const missed: UpgradedRecipeLine[] = [];

    for (const line of lines) {
      const { before } = line;
      const updated = await tx
        .update(recipeIngredients)
        .set({ name: line.name, unit: line.unit, amountMax: line.amountMax })
        .where(
          and(
            eq(recipeIngredients.id, before.id),
            eq(recipeIngredients.name, before.name),
            holds(recipeIngredients.unit, before.unit),
            holds(recipeIngredients.amount, before.amount),
            holds(recipeIngredients.amountMax, before.amountMax)
          )
        )
        .returning({ id: recipeIngredients.id });

      (updated.length > 0 ? written : missed).push(line);
    }

    const recipeIds = [...new Set(written.map((line) => line.before.recipeId))];

    if (recipeIds.length === 0) return [];
    const versions = await tx
      .select({ id: recipes.id, version: recipes.version })
      .from(recipes)
      .where(inArray(recipes.id, recipeIds))
      .for("update");

    for (const { id, version } of versions) {
      await tx
        .update(recipes)
        .set({ version: version + 1 })
        .where(eq(recipes.id, id));
    }

    // A line the guard missed was edited: its old keys may still be its own.
    await copySharesTx(
      tx,
      new Map(
        recipeIds.map((recipeId) => [
          recipeId,
          {
            copies: written.flatMap((line) =>
              line.before.recipeId === recipeId ? [line.shares] : []
            ),
            held: new Set([
              ...(held.get(recipeId) ?? []),
              ...missed.flatMap((line) =>
                line.before.recipeId === recipeId ? line.shares.from : []
              ),
            ]),
          },
        ])
      )
    );

    return written.map((line) => line.before.id);
  });
}

/** Copy each recipe's AI nutrition shares to its lines' new keys (`sharesCopied`). */
export async function copyRecipeShares(copies: RecipeShareCopies): Promise<void> {
  if (copies.size === 0) return;
  await db.transaction((tx) => copySharesTx(tx, copies));
}

async function copySharesTx(tx: DbTransaction, copies: RecipeShareCopies): Promise<void> {
  const recipeIds = [...copies].flatMap(([id, recipe]) => (recipe.copies.length > 0 ? [id] : []));

  if (recipeIds.length === 0) return;
  const estimates = await tx
    .select({ recipeId: recipeNutritionEstimates.recipeId, lines: recipeNutritionEstimates.lines })
    .from(recipeNutritionEstimates)
    .where(inArray(recipeNutritionEstimates.recipeId, recipeIds))
    .for("update");

  for (const { recipeId, lines: shares } of estimates) {
    const recipe = copies.get(recipeId)!;
    const copied = sharesCopied(shares, recipe.copies, recipe.held);

    if (copied) {
      await tx
        .update(recipeNutritionEstimates)
        .set({ lines: copied })
        .where(eq(recipeNutritionEstimates.recipeId, recipeId));
    }
  }
}

/** The tables whose rows store a grocery's unit. */
const unitTables = { groceries, recurring: recurringGroceries } as const;

export type UnitTable = keyof typeof unitTables;

/** Up to `limit` rows with a unit after `afterId`, by id. */
export async function listUnitsAfter(
  table: UnitTable,
  afterId: string | null,
  limit: number
): Promise<Array<{ id: string; unit: string }>> {
  const rows = unitTables[table];
  const found = await db
    .select({ id: rows.id, unit: rows.unit })
    .from(rows)
    .where(and(isNotNull(rows.unit), afterId ? gt(rows.id, afterId) : undefined))
    .orderBy(asc(rows.id))
    .limit(limit);

  return found.flatMap(({ id, unit }) => (unit === null ? [] : [{ id, unit }]));
}

/** Write each row's unit where it still holds the unit read. Answers how many were written. */
export async function writeUpgradedUnits(
  table: UnitTable,
  units: ReadonlyArray<{ id: string; before: string; unit: string }>
): Promise<number> {
  if (units.length === 0) return 0;
  const rows = unitTables[table];

  return await db.transaction(async (tx) => {
    let written = 0;

    for (const { id, before, unit } of units) {
      const updated = await tx
        .update(rows)
        .set({ unit })
        .where(and(eq(rows.id, id), eq(rows.unit, before)))
        .returning({ id: rows.id });

      written += updated.length;
    }

    return written;
  });
}
