import type { SQL } from "drizzle-orm";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lte,
  max,
  notExists,
  sql,
} from "drizzle-orm";
import z from "zod";

import type { Db } from "@norish/db/drizzle";
import type {
  GroceryDto,
  GroceryInsertDto,
  GroceryUpdateDto,
} from "@norish/shared/contracts/dto/groceries";
import type { GroceryNameCount } from "@norish/shared/lib/grocery-names";
import { db } from "@norish/db/drizzle";
import {
  archivedGroceries,
  groceries,
  plannedItemGroceries,
  recipeIngredients,
  recipes,
} from "@norish/db/schema";
import {
  GroceryInsertBaseSchema,
  GrocerySelectBaseSchema,
  GroceryUpdateBaseSchema,
} from "@norish/shared/contracts/zod";

import type { IngredientRef } from "./ingredient-aliases";
import { deleteGroceriesAt } from "./archived-groceries";
import { lockGroceryList } from "./grocery-list-lock";
import { assertOwnReferences, householdRow, householdRows, ownRowIds } from "./household-rows";
import { settleEditedLine } from "./meal-shares";
import { buildPolicyCondition, recipeOpenCondition, usableBy } from "./recipes";

/** A grocery as its household reads it: its recipe line only while the household may use that
 * recipe, so a line from one out of reach (or only shared with it) carries no reference to it. */
async function readerColumns(householdId: string, executor: Db = db) {
  const all = getTableColumns(groceries);
  const viewable = await buildPolicyCondition(
    { householdId },
    recipes.householdId,
    "use",
    executor
  );

  if (!viewable) return all;
  const inView = db
    .select({ one: sql`1` })
    .from(recipeIngredients)
    .innerJoin(recipes, eq(recipeIngredients.recipeId, recipes.id))
    .where(and(eq(recipeIngredients.id, groceries.recipeIngredientId), viewable));

  return {
    ...all,
    recipeIngredientId: sql<
      string | null
    >`CASE WHEN EXISTS (${inView}) THEN ${groceries.recipeIngredientId} END`,
  };
}

/**
 * The food a Store's grocery names now: what a lookup queued for that grocery files its answer under
 * when it runs. Null where it names none, or is gone from the Store.
 */
export async function findStoreGroceryFood(
  storeId: string,
  groceryId: string
): Promise<string | null> {
  const [row] = await db
    .select({ ingredientId: groceries.ingredientId })
    .from(groceries)
    .where(and(eq(groceries.id, groceryId), eq(groceries.storeId, storeId)));

  return row?.ingredientId ?? null;
}

/** The grocery last added under this name on the household's list. */
export async function findNewestGroceryNamed(
  householdId: string,
  name: string
): Promise<GroceryDto | null> {
  const [row] = await db
    .select(await readerColumns(householdId))
    .from(groceries)
    .where(and(eq(groceries.householdId, householdId), eq(groceries.name, name)))
    .orderBy(desc(groceries.createdAt))
    .limit(1);

  return row ? GrocerySelectBaseSchema.parse(row) : null;
}

export async function getGroceriesByIds(ids: string[], householdId: string): Promise<GroceryDto[]> {
  if (ids.length === 0) return [];

  const rows = await db
    .select(await readerColumns(householdId))
    .from(groceries)
    .where(householdRows(groceries, householdId, ids));

  const parsed = z.array(GrocerySelectBaseSchema).safeParse(rows);

  if (!parsed.success) throw new Error("Failed to parse groceries by ids");

  return parsed.data;
}

/** The recipe line a household's grocery came from, as stored, whether or not it is in view. */
export async function getGroceryRecipeLine(
  groceryId: string,
  householdId: string
): Promise<string | null> {
  const [row] = await db
    .select({ recipeIngredientId: groceries.recipeIngredientId })
    .from(groceries)
    .where(householdRow(groceries, householdId, groceryId));

  return row?.recipeIngredientId ?? null;
}

/** The household's groceries' texts and the food each names, by id; one naming no food has none (ADR-0037). */
export async function findGroceryFoods(
  ids: readonly string[],
  householdId: string
): Promise<Map<string, { name: string | null; food: IngredientRef | null }>> {
  if (ids.length === 0) return new Map();

  const rows = await db
    .select({
      id: groceries.id,
      name: groceries.name,
      aliasId: groceries.ingredientAliasId,
      ingredientId: groceries.ingredientId,
    })
    .from(groceries)
    .where(householdRows(groceries, householdId, [...new Set(ids)]));

  return new Map(
    rows.map(({ id, name, aliasId, ingredientId }) => [
      id,
      { name, food: aliasId && ingredientId ? { aliasId, ingredientId } : null },
    ])
  );
}

// Each Store numbers its groceries from 0, so a tie goes to no Store first, as the page shows
// them, then to the Store and the id.
const LIST_ORDER = [
  asc(groceries.sortOrder),
  sql`${groceries.storeId} asc nulls first`,
  asc(groceries.id),
];

export async function listGroceriesByHousehold(
  householdId: string,
  options?: { includeDone?: boolean },
  tx: Db = db
): Promise<GroceryDto[]> {
  const includeDone = options?.includeDone ?? true;
  const household = eq(groceries.householdId, householdId);

  const rows = await tx
    .select(await readerColumns(householdId, tx))
    .from(groceries)
    .where(includeDone ? household : and(household, eq(groceries.isDone, false)))
    .orderBy(...LIST_ORDER);

  return parseRows(rows, "groceries");
}

/** On the list from no recipe and for no Planned Meal, as an Archived Grocery's `writtenByHand`. */
const listedByHand = () =>
  and(
    isNull(groceries.recipeIngredientId),
    notExists(
      db
        .select({ id: plannedItemGroceries.id })
        .from(plannedItemGroceries)
        .where(eq(plannedItemGroceries.groceryId, groceries.id))
    )
  );

/** The household's groceries on the list, done or open, and its Archived Groceries, by name; with
 * `byHandOnly` those a member wrote. */
export async function listGroceryNames(
  householdId: string,
  { byHandOnly = false } = {}
): Promise<GroceryNameCount[]> {
  const [listed, archived] = await Promise.all([
    countNames(groceries, householdId, byHandOnly ? listedByHand() : undefined),
    countNames(
      archivedGroceries,
      householdId,
      byHandOnly ? eq(archivedGroceries.writtenByHand, true) : undefined
    ),
  ]);

  return [...listed, ...archived];
}

async function countNames(
  table: typeof groceries | typeof archivedGroceries,
  householdId: string,
  condition: SQL | undefined
): Promise<GroceryNameCount[]> {
  const rows = await db
    .select({ name: table.name, count: count(), newest: max(table.createdAt) })
    .from(table)
    .where(and(eq(table.householdId, householdId), condition))
    .groupBy(table.name);

  return rows.flatMap(({ name, count, newest }) =>
    name && newest ? [{ name, count, newest }] : []
  );
}

/**
 * What a create leaves behind: the rows made, and every active sibling in the
 * same Store shifted down to make room at the top. Making room is not an edit
 * of the rows that move, so their versions stay and a write queued on them
 * still lands (ADR-0004). The shifted rows are handed back so the answer and
 * the household's `updated` event carry their new sort order.
 */
export interface CreatedGroceries {
  created: GroceryDto[];
  shifted: GroceryDto[];
}

function parseRows(rows: unknown[], what: string): GroceryDto[] {
  const parsed = z.array(GrocerySelectBaseSchema).safeParse(rows);

  if (!parsed.success) throw new Error(`Failed to parse ${what}`);

  return parsed.data;
}

export async function createGroceries(
  items: { id: string; groceries: GroceryInsertDto }[],
  householdId: string,
  tx: Db = db
): Promise<CreatedGroceries> {
  if (!items.length) return { created: [], shifted: [] };

  const prepared = items.map(({ id, groceries }) => {
    const parsed = GroceryInsertBaseSchema.safeParse(groceries);

    if (!parsed.success) {
      throw new Error("Invalid GroceryInsertDto in batch");
    }

    return { ...parsed.data, id };
  });

  return await tx.transaction(async (trx) => {
    const columns = await readerColumns(householdId, trx);

    await lockGroceryList(trx, householdId);
    if (prepared.some((item) => item.householdId !== householdId)) {
      throw new Error("Groceries are created in the household whose list is locked");
    }
    await assertOwnReferences(
      householdId,
      {
        storeIds: prepared.map((item) => item.storeId),
        recurringGroceryIds: prepared.map((item) => item.recurringGroceryId),
        ingredientIds: prepared.map((item) => item.ingredientId),
        ingredientAliasIds: prepared.map((item) => item.ingredientAliasId),
      },
      trx
    );

    // Group items by storeId for efficient updates
    const storeGroups = new Map<string | null, typeof prepared>();

    for (const item of prepared) {
      const storeKey = item.storeId ?? null;
      const group = storeGroups.get(storeKey) ?? [];

      group.push(item);
      storeGroups.set(storeKey, group);
    }

    // Shift each Store's open lines down; their versions stay, as a planned item's slot-mates do.
    const shifted: GroceryDto[] = [];

    for (const [storeId, storeItems] of storeGroups) {
      const rows = await trx
        .update(groceries)
        .set({
          sortOrder: sql`${groceries.sortOrder} + ${storeItems.length}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(groceries.householdId, householdId),
            eq(groceries.isDone, false),
            storeId ? eq(groceries.storeId, storeId) : isNull(groceries.storeId)
          )
        )
        .returning(columns);

      shifted.push(...parseRows(rows, "shifted groceries"));
    }

    const nextSortOrderByStore = new Map<string | null, number>();

    // Insert new groceries with sortOrder: 0, 1, 2... inside each store group.
    const valuesToInsert = prepared.map((p) => {
      const storeKey = p.storeId ?? null;
      const sortOrder = nextSortOrderByStore.get(storeKey) ?? 0;

      nextSortOrderByStore.set(storeKey, sortOrder + 1);

      return {
        ...(p as any),
        sortOrder,
      };
    });

    const inserted = await trx.insert(groceries).values(valuesToInsert).returning(columns);

    return { created: parseRows(inserted, "created groceries"), shifted };
  });
}

export async function updateGroceries(
  input: GroceryUpdateDto[],
  householdId: string,
  tx: Db = db
): Promise<GroceryDto[]> {
  const parsed = z.array(GroceryUpdateBaseSchema).safeParse(input);

  if (!parsed.success) throw new Error("Invalid GroceryUpdateDto array");

  return await tx.transaction(async (trx) => {
    const columns = await readerColumns(householdId, trx);

    await lockGroceryList(trx, householdId);
    await assertOwnReferences(
      householdId,
      {
        storeIds: parsed.data.map((g) => g.storeId),
        recurringGroceryIds: parsed.data.map((g) => g.recurringGroceryId),
        ingredientIds: parsed.data.map((g) => g.ingredientId),
        ingredientAliasIds: parsed.data.map((g) => g.ingredientAliasId),
      },
      trx
    );

    const updatedGroceries: GroceryDto[] = [];

    for (const g of parsed.data) {
      const [row] = await trx
        .update(groceries)
        .set({ ...(g as any), version: sql`${groceries.version} + 1` })
        .where(householdRow(groceries, householdId, g.id, g.version))
        .returning(columns);

      if (row) {
        const validated = GrocerySelectBaseSchema.safeParse(row);

        if (!validated.success) {
          throw new Error(`Failed to parse updated grocery (id=${g.id})`);
        }
        if (g.name !== undefined || g.unit !== undefined) {
          await settleEditedLine(trx, householdId, validated.data);
        }
        updatedGroceries.push(validated.data);
      }
    }

    return updatedGroceries;
  });
}

/** Hard-deletes the household's groceries at their versions, only done ones in `doneIn`'s Store if given.
 * A bulk removal `remember`s them as Archived Groceries, and by `clearId` for `undoGroceryClear`. */
export async function deleteGroceryByIds(
  items: Array<{ id: string; version: number }>,
  householdId: string,
  {
    remember = false,
    doneIn,
    clearId,
  }: { remember?: boolean; doneIn?: { storeId: string | null }; clearId?: string } = {}
): Promise<{ deletedIds: string[]; staleIds: string[] }> {
  if (items.length === 0) {
    return { deletedIds: [], staleIds: [] };
  }

  return await db.transaction(async (trx) => {
    await lockGroceryList(trx, householdId);

    const done =
      doneIn &&
      and(
        eq(groceries.isDone, true),
        doneIn.storeId ? eq(groceries.storeId, doneIn.storeId) : isNull(groceries.storeId)
      );

    return deleteGroceriesAt(trx, householdId, items, { condition: done, remember, clearId });
  });
}

/** The nightly cleanup, a household at a time; it forgets the lines, unlike a clear. */
export async function deleteDoneGroceriesBefore(beforeDate: string): Promise<number> {
  const old = and(
    eq(groceries.isDone, true),
    lte(groceries.updatedAt, new Date(beforeDate)),
    isNull(groceries.recurringGroceryId)
  );
  const lists = await db
    .selectDistinct({ householdId: groceries.householdId })
    .from(groceries)
    .where(old);
  let deleted = 0;

  for (const { householdId } of lists) {
    deleted += await db.transaction(async (trx) => {
      await lockGroceryList(trx, householdId);
      const items = await trx
        .select({ id: groceries.id, version: groceries.version })
        .from(groceries)
        .where(and(eq(groceries.householdId, householdId), old));
      const { deletedIds } = await deleteGroceriesAt(trx, householdId, items, { remember: false });

      return deletedIds.length;
    });
  }

  return deleted;
}

/** The household each grocery belongs to, by id, for the household guard. */
/** The household's groceries among these that still exist; another household's is refused. */
export async function ownGroceryIds(
  householdId: string,
  groceryIds: string[]
): Promise<Set<string>> {
  return ownRowIds(groceries, householdId, groceryIds);
}

/**
 * Reorder groceries within a store
 * Updates sortOrder for multiple groceries in a single transaction
 * Optionally updates storeId for items that moved between stores
 */
export async function reorderGroceriesInStore(
  updates: { id: string; version: number; sortOrder: number; storeId?: string | null }[],
  householdId: string
): Promise<GroceryDto[]> {
  if (updates.length === 0) return [];

  return await db.transaction(async (trx) => {
    const columns = await readerColumns(householdId, trx);

    await lockGroceryList(trx, householdId);
    await assertOwnReferences(householdId, { storeIds: updates.map((u) => u.storeId) }, trx);

    const updatedGroceries: GroceryDto[] = [];

    for (const { id, version, sortOrder, storeId } of updates) {
      // Build update object - always update sortOrder, optionally update storeId
      const updateData: { sortOrder: number; updatedAt: Date; storeId?: string | null } = {
        sortOrder,
        updatedAt: new Date(),
      };

      // Only include storeId if explicitly provided (even if null for "unsorted")
      if (storeId !== undefined) {
        updateData.storeId = storeId;
      }

      const [row] = await trx
        .update(groceries)
        .set({ ...updateData, version: sql`${groceries.version} + 1` })
        .where(householdRow(groceries, householdId, id, version))
        .returning(columns);

      if (row) {
        const validated = GrocerySelectBaseSchema.safeParse(row);

        if (!validated.success) {
          throw new Error(`Failed to parse reordered grocery (id=${id})`);
        }
        updatedGroceries.push(validated.data);
      }
    }

    return updatedGroceries;
  });
}

/**
 * Mark all active (not done) groceries in a store as done
 * Returns the updated groceries
 */
export async function markAllDoneInStore(
  householdId: string,
  storeId: string | null,
  groceriesToMark?: Array<{ id: string; version: number }>
): Promise<GroceryDto[]> {
  if (groceriesToMark && groceriesToMark.length === 0) return [];

  return await db.transaction(async (trx) => {
    const columns = await readerColumns(householdId, trx);

    await lockGroceryList(trx, householdId);

    if (!groceriesToMark) {
      const whereConditions = [
        eq(groceries.householdId, householdId),
        eq(groceries.isDone, false),
        storeId ? eq(groceries.storeId, storeId) : isNull(groceries.storeId),
      ];

      const rows = await trx
        .update(groceries)
        .set({ isDone: true, updatedAt: new Date(), version: sql`${groceries.version} + 1` })
        .where(and(...whereConditions))
        .returning(columns);

      return parseRows(rows, "marked groceries");
    }

    const updatedRows: unknown[] = [];

    for (const grocery of groceriesToMark) {
      const whereConditions = [
        eq(groceries.householdId, householdId),
        eq(groceries.id, grocery.id),
        eq(groceries.version, grocery.version),
        eq(groceries.isDone, false),
        storeId ? eq(groceries.storeId, storeId) : isNull(groceries.storeId),
      ];

      const [row] = await trx
        .update(groceries)
        .set({ isDone: true, updatedAt: new Date(), version: sql`${groceries.version} + 1` })
        .where(and(...whereConditions))
        .returning(columns);

      if (row) {
        updatedRows.push(row);
      }
    }

    return parseRows(updatedRows, "marked groceries");
  });
}

/** File the household's grocery under one of its Stores, or none. */
export async function assignGroceryToStore(
  groceryId: string,
  newStoreId: string | null,
  householdId: string,
  version?: number
): Promise<GroceryDto | null> {
  const [updated] = await db.transaction(async (trx) => {
    // A merge writes the Store it read under the lock, so a move waits for it.
    await lockGroceryList(trx, householdId);
    await assertOwnReferences(householdId, { storeIds: [newStoreId] }, trx);

    return trx
      .update(groceries)
      .set({ storeId: newStoreId, updatedAt: new Date(), version: sql`${groceries.version} + 1` })
      .where(householdRow(groceries, householdId, groceryId, version))
      .returning(await readerColumns(householdId, trx));
  });

  if (!updated) return null;

  const validatedUpdate = GrocerySelectBaseSchema.safeParse(updated);

  if (!validatedUpdate.success) {
    throw new Error("Failed to parse updated grocery");
  }

  return validatedUpdate.data;
}

/** A recipe line's recipe, and whether the household may use it or only views it through a share. */
export type GroceryRecipeInfo = { recipeId: string; recipeName: string; usable: boolean };

/**
 * The recipe of each grocery line a recipe added, by recipe line id, for the recipes the
 * household may open now (`recipeOpenCondition`). One out of view lists with the hand-added.
 */
export async function getRecipeInfoForGroceries(
  recipeIngredientIds: string[],
  householdId: string
): Promise<Map<string, GroceryRecipeInfo>> {
  if (recipeIngredientIds.length === 0) return new Map();

  const reader = { householdId };
  const [viewable, usable] = await Promise.all([
    recipeOpenCondition(householdId),
    usableBy(reader),
  ]);

  const rows = await db
    .select({
      recipeIngredientId: recipeIngredients.id,
      recipeId: recipes.id,
      recipeName: recipes.name,
      householdId: recipes.householdId,
    })
    .from(recipeIngredients)
    .innerJoin(recipes, eq(recipeIngredients.recipeId, recipes.id))
    .where(and(inArray(recipeIngredients.id, recipeIngredientIds), viewable));

  return new Map(
    rows.map((r) => [
      r.recipeIngredientId,
      { recipeId: r.recipeId, recipeName: r.recipeName, usable: usable(r.householdId) },
    ])
  );
}
