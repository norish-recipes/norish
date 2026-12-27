import type { AnyColumn, SQL } from "drizzle-orm";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  lte,
  ne,
  notExists,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { PlannedItemEdit } from "@norish/shared/contracts/zod";
import { db } from "@norish/db/drizzle";
import { households, plannedItems, recipes } from "@norish/db/schema";
import { plannedItemEditTarget } from "@norish/shared/contracts/zod";

import type { FollowedGroceries, MealFoods } from "./meal-groceries";
import type { MutationOutcome } from "./mutation-outcomes";
import type { HouseholdCopy } from "./saved-copies";
import type { RemovedShareLink } from "./share-link-helpers";
import { lockGroceryList } from "./grocery-list-lock";
import { currentHouseholdIdSql } from "./household-members";
import { householdRow, ownRowIds } from "./household-rows";
import { householdsSharingWithSql } from "./household-shares";
import { followMealTx } from "./meal-groceries";
import { endMealShares, holdMealRecipes } from "./meal-shares";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import { PRIMARY_IMAGE_SQL } from "./recipe-primary-image";
import { buildPolicyCondition, entryNamesRecipe, sharedEntryNamesRecipe } from "./recipes";
import { householdCopy } from "./saved-copies";
import { deletePlannedItemShareLinks } from "./share-link-helpers";

type PlannedItem = typeof plannedItems.$inferSelect;
type PlannedItemInsert = typeof plannedItems.$inferInsert;
type PlannedItemSlot = PlannedItem["slot"];

/** A plan entry as screens read it, on the plan of `householdId`. `joinedHouseholdId`: the
 * household of the shared entry it was added from, while that one is in view on its day and slot. */
export type PlannedItemWithRecipe = Omit<PlannedItem, "sourcePlannedItemId" | "servings"> & {
  joinedHouseholdId: string | null;
  recipeName: string | null;
  recipeImage: string | null;
  /** The meal's servings: its own, else the recipe's. */
  servings: number | null;
  recipeServings: number | null;
  calories: number | null;
};

const PLAN_ORDER = [asc(plannedItems.date), asc(plannedItems.slot), asc(plannedItems.sortOrder)];

/** The other of two entries that read as one: the source of an own entry, or the reverse. */
const otherEntry = alias(plannedItems, "other_entry");

/** Whether `added` was added from `source` on its day and slot, `source` on a plan shared with
 * `householdId` now: the two read as one entry (ADR-0045). */
type EntryColumns = Record<
  "id" | "sourcePlannedItemId" | "date" | "slot" | "householdId",
  AnyColumn
>;

function joinedOn(added: EntryColumns, source: EntryColumns, householdId: string): SQL | undefined {
  return and(
    eq(source.id, added.sourcePlannedItemId),
    eq(source.date, added.date),
    eq(source.slot, added.slot),
    inArray(source.householdId, householdsSharingWithSql(householdId, "mealPlan"))
  );
}

/**
 * Every read of plan entries as screens show them, of the household's entries `where` names.
 * A recipe the household may not view (any more) shows its title only: no id, picture or numbers.
 */
async function selectWithRecipe(
  householdId: string,
  where: SQL | undefined,
  orderBy: SQL[] = PLAN_ORDER
): Promise<PlannedItemWithRecipe[]> {
  const condition = await buildPolicyCondition({ householdId }, recipes.householdId, "view");
  const viewable = condition ? sql`(${condition})` : sql`true`;
  const ifViewable = <T>(value: SQL<unknown> | AnyColumn) =>
    sql<T | null>`CASE WHEN ${viewable} THEN ${value} END`;

  const rows = await db
    .select({
      id: plannedItems.id,
      householdId: plannedItems.householdId,
      joinedHouseholdId: otherEntry.householdId,
      userId: plannedItems.userId,
      date: plannedItems.date,
      slot: plannedItems.slot,
      sortOrder: plannedItems.sortOrder,
      itemType: plannedItems.itemType,
      recipeId: ifViewable<string>(plannedItems.recipeId).as("recipeId"),
      title: plannedItems.title,
      version: plannedItems.version,
      createdAt: plannedItems.createdAt,
      updatedAt: plannedItems.updatedAt,
      recipeName: recipes.name,
      recipeImage: ifViewable<string>(PRIMARY_IMAGE_SQL).as("recipeImage"),
      servings: ifViewable<number>(plannedItems.servings).as("servings"),
      recipeServings: ifViewable<number>(recipes.servings).as("recipeServings"),
      calories: ifViewable<number>(recipes.calories).as("calories"),
    })
    .from(plannedItems)
    .leftJoin(recipes, eq(plannedItems.recipeId, recipes.id))
    .leftJoin(otherEntry, joinedOn(plannedItems, otherEntry, householdId))
    .where(and(eq(plannedItems.householdId, householdId), where))
    .orderBy(...orderBy);

  return rows.map((row) => ({ ...row, servings: row.servings ?? row.recipeServings }));
}

export async function listPlannedItemsByHouseholdAndDateRange(
  householdId: string,
  startDate: string,
  endDate: string
): Promise<PlannedItemWithRecipe[]> {
  return selectWithRecipe(
    householdId,
    and(gte(plannedItems.date, startDate), lte(plannedItems.date, endDate))
  );
}

/** A plan entry as a household its plan is shared with reads it: what it shows, nothing more. */
export type SharedPlanEntry = Omit<PlannedItemWithRecipe, "createdAt" | "updatedAt">;

/** These households' entries in the range as the reader reads them: the note, the recipe it names
 * (`sharedEntryNamesRecipe`) or nothing; `besideOwn` leaves out one an own entry stands for. */
export async function listSharedPlanItems(
  readerHouseholdId: string,
  householdIds: readonly string[],
  startDate: string,
  endDate: string,
  besideOwn = false
): Promise<SharedPlanEntry[]> {
  if (householdIds.length === 0) return [];
  const names = await sharedEntryNamesRecipe(readerHouseholdId);
  const named = names ? sql`(${names})` : sql`true`;
  const ifNamed = <T>(value: SQL<unknown> | AnyColumn) =>
    sql<T | null>`CASE WHEN ${named} THEN ${value} END`;

  const rows = await db
    .select({
      id: plannedItems.id,
      householdId: plannedItems.householdId,
      date: plannedItems.date,
      slot: plannedItems.slot,
      sortOrder: plannedItems.sortOrder,
      itemType: plannedItems.itemType,
      recipeId: ifNamed<string>(recipes.id).as("recipeId"),
      title: plannedItems.title,
      version: plannedItems.version,
      recipeName: ifNamed<string>(recipes.name).as("recipeName"),
      recipeImage: ifNamed<string>(PRIMARY_IMAGE_SQL).as("recipeImage"),
    })
    .from(plannedItems)
    .leftJoin(recipes, entryNamesRecipe(recipes.id))
    .where(
      and(
        inArray(plannedItems.householdId, [...householdIds]),
        gte(plannedItems.date, startDate),
        lte(plannedItems.date, endDate),
        besideOwn
          ? notExists(
              db
                .select({ id: otherEntry.id })
                .from(otherEntry)
                .where(
                  and(
                    eq(otherEntry.householdId, readerHouseholdId),
                    joinedOn(otherEntry, plannedItems, readerHouseholdId)
                  )
                )
            )
          : undefined
      )
    )
    .orderBy(...PLAN_ORDER);

  return rows.map((row) => ({
    ...row,
    joinedHouseholdId: null,
    userId: null,
    servings: null,
    recipeServings: null,
    calories: null,
  }));
}

/** The household's entries a member added, from `fromDate` on: what their calendar carries. */
export async function listPlannedItemsAddedBy(
  householdId: string,
  userId: string,
  fromDate: string
): Promise<PlannedItemWithRecipe[]> {
  return selectWithRecipe(
    householdId,
    and(eq(plannedItems.userId, userId), gte(plannedItems.date, fromDate))
  );
}

export async function listPlannedItemsWithRecipeBySlot(
  householdId: string,
  date: string,
  slot: PlannedItemSlot
): Promise<PlannedItemWithRecipe[]> {
  return selectWithRecipe(
    householdId,
    and(eq(plannedItems.date, date), eq(plannedItems.slot, slot)),
    [asc(plannedItems.sortOrder)]
  );
}

export async function getPlannedItemWithRecipeById(
  id: string,
  householdId: string
): Promise<PlannedItemWithRecipe | null> {
  const [row] = await selectWithRecipe(householdId, householdRow(plannedItems, householdId, id));

  return row ?? null;
}

/** Whether the entry is in the household the account is in now, another one, or gone. */
export async function findPlannedItemPlace(
  itemId: string,
  userId: string
): Promise<"current" | "elsewhere" | null> {
  const [row] = await db
    .select({
      current: sql<boolean>`${inArray(plannedItems.householdId, currentHouseholdIdSql(userId))}`,
    })
    .from(plannedItems)
    .where(eq(plannedItems.id, itemId))
    .limit(1);

  if (!row) return null;

  return row.current ? "current" : "elsewhere";
}

export async function listPlannedItemsBySlot(
  householdId: string,
  date: string,
  slot: PlannedItemSlot
): Promise<PlannedItem[]> {
  return await db
    .select()
    .from(plannedItems)
    .where(
      and(
        eq(plannedItems.householdId, householdId),
        eq(plannedItems.date, date),
        eq(plannedItems.slot, slot)
      )
    )
    .orderBy(asc(plannedItems.sortOrder));
}

export async function getPlannedItemById(
  id: string,
  householdId: string
): Promise<PlannedItem | null> {
  const [row] = await db
    .select()
    .from(plannedItems)
    .where(householdRow(plannedItems, householdId, id))
    .limit(1);

  return row ?? null;
}

/** Inserts the item last in its slot, under the household lock. */
async function insertLastTx(trx: Transaction, input: PlannedItemInsert): Promise<PlannedItem> {
  const [last] = await trx
    .select({ sortOrder: plannedItems.sortOrder })
    .from(plannedItems)
    .where(
      and(
        eq(plannedItems.householdId, input.householdId),
        eq(plannedItems.date, input.date),
        eq(plannedItems.slot, input.slot)
      )
    )
    .orderBy(desc(plannedItems.sortOrder))
    .limit(1);

  // Stored explicitly, so a later edit of the recipe's servings leaves the meal as planned.
  let { servings } = input;

  if (servings === undefined && input.recipeId) {
    const [recipe] = await trx
      .select({ servings: recipes.servings })
      .from(recipes)
      .where(eq(recipes.id, input.recipeId));

    servings = recipe?.servings;
  }

  const [row] = await trx
    .insert(plannedItems)
    .values({ ...input, servings, sortOrder: (last?.sortOrder ?? -1) + 1 })
    .returning();

  if (!row) {
    throw new Error("Failed to create planned item");
  }

  return row;
}

export async function createPlannedItem(input: PlannedItemInsert): Promise<PlannedItem> {
  return await db.transaction(async (trx) => {
    await lockHousehold(trx, input.householdId);

    return insertLastTx(trx, input);
  });
}

/** The household's entry added from another household's planned item; null when it has none. */
async function findPlannedItemFrom(
  householdId: string,
  sourceId: string,
  conn: Transaction | typeof db = db
): Promise<PlannedItem | null> {
  const [row] = await conn
    .select()
    .from(plannedItems)
    .where(
      and(eq(plannedItems.householdId, householdId), eq(plannedItems.sourcePlannedItemId, sourceId))
    )
    .limit(1);

  return row ?? null;
}

/** Plans an item added from another household's planned item once per household: a second add,
 * however close, finds the first under the household lock; `created` says which happened. */
export async function createPlannedItemFrom(
  input: PlannedItemInsert & { sourcePlannedItemId: string }
): Promise<{ item: PlannedItem; created: boolean }> {
  return await db.transaction(async (trx) => {
    await lockHousehold(trx, input.householdId);
    const held = await findPlannedItemFrom(input.householdId, input.sourcePlannedItemId, trx);

    return held
      ? { item: held, created: false }
      : { item: await insertLastTx(trx, input), created: true };
  });
}

/** What the household holds of another household's planned item: its own entry from it, and on
 * which day; `own` when the item is on the household's own plan. Null once the item is gone. */
export async function plannedItemCopyState(
  householdId: string,
  itemId: string
): Promise<HouseholdCopy<{ id: string; date: string }> | null> {
  const [source] = await db
    .select({ householdId: plannedItems.householdId })
    .from(plannedItems)
    .where(eq(plannedItems.id, itemId));

  return householdCopy(source, householdId, itemId, async () => {
    const added = await findPlannedItemFrom(householdId, itemId);

    return added && { id: added.id, date: added.date };
  });
}

export async function deletePlannedItem(
  id: string,
  householdId: string,
  version?: number
): Promise<
  MutationOutcome<{
    deletedItem: PlannedItem;
    reindexedItems: PlannedItem[];
    removedShareLinks: RemovedShareLink[];
    /** What its groceries became; null where none changed. */
    groceries: FollowedGroceries | null;
  }>
> {
  return await db.transaction(async (trx) => {
    await lockPlanAndGroceries(trx, householdId, [id]);

    // Under the household lock, so the links are the item's exactly when it is deleted below.
    const removedShareLinks = await deletePlannedItemShareLinks(
      trx,
      householdRow(plannedItems, householdId, id, version)
    );
    // Held at its version before any grocery changes, so a stale delete changes none.
    const [deletedItem] = await trx
      .select()
      .from(plannedItems)
      .where(householdRow(plannedItems, householdId, id, version))
      .for("update");

    if (!deletedItem) {
      return staleOutcome();
    }
    // Read before the meal's shares go with it.
    const groceries = await followMealTx(trx, householdId, id, 0, null);

    await trx.delete(plannedItems).where(eq(plannedItems.id, id));

    const remaining = await trx
      .select()
      .from(plannedItems)
      .where(
        and(
          eq(plannedItems.householdId, deletedItem.householdId),
          eq(plannedItems.date, deletedItem.date),
          eq(plannedItems.slot, deletedItem.slot)
        )
      )
      .orderBy(asc(plannedItems.sortOrder));

    const updated: PlannedItem[] = [];

    for (let i = 0; i < remaining.length; i += 1) {
      const item = remaining[i];

      if (!item) continue;
      const [row] = await trx
        .update(plannedItems)
        .set({ sortOrder: i, updatedAt: new Date() })
        .where(eq(plannedItems.id, item.id))
        .returning();

      if (row) updated.push(row);
    }

    return appliedOutcome({ deletedItem, reindexedItems: updated, removedShareLinks, groceries });
  });
}

/** The nightly cleanup, a household at a time; it leaves their groceries as they are. */
export async function deletePlannedItemsBefore(beforeDate: string): Promise<number> {
  const old = lte(plannedItems.date, beforeDate);
  const plans = await db
    .selectDistinct({ householdId: plannedItems.householdId })
    .from(plannedItems)
    .where(old);
  let deleted = 0;

  for (const { householdId } of plans) {
    deleted += await db.transaction(async (trx) => {
      const items = and(eq(plannedItems.householdId, householdId), old);
      const rows = await trx.select({ id: plannedItems.id }).from(plannedItems).where(items);
      const ids = rows.map((row) => row.id);

      await lockPlanAndGroceries(trx, householdId, ids);
      await endMealShares(trx, ids);
      const result = await trx
        .delete(plannedItems)
        .where(and(items, inArray(plannedItems.id, ids)));

      return result.rowCount ?? 0;
    });
  }

  return deleted;
}

/** Where a move puts the item; no index: last in the slot. */
type PlannedItemMove = { date: string; slot: PlannedItemSlot; index?: number };

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Every write that renumbers a household's slots locks its household row first, so two queue, not deadlock.
async function lockHousehold(trx: Transaction, householdId: string) {
  await trx
    .select({ id: households.id })
    .from(households)
    .where(eq(households.id, householdId))
    .for("no key update");
}

/**
 * The one lock order of a write to both the plan and the groceries: the grocery list, the household
 * row, the recipes behind these meals and recipe lines in id order, the plan's rows, then the
 * groceries and their shares. A recipe's or an account's delete takes them so too, and a recipe's
 * edit from the recipe on.
 */
export async function lockPlanAndGroceries(
  trx: Transaction,
  householdId: string,
  itemIds: string[],
  recipeLineIds: string[] = []
) {
  await lockGroceryList(trx, householdId);
  await lockHousehold(trx, householdId);
  await holdMealRecipes(trx, itemIds, recipeLineIds);
}

// Under the household lock: a second write at the same version waits, then finds no row at that version.
async function selectCurrent(
  trx: Transaction,
  itemId: string,
  householdId: string,
  version?: number
) {
  await lockHousehold(trx, householdId);

  const [current] = await trx
    .select()
    .from(plannedItems)
    .where(householdRow(plannedItems, householdId, itemId, version))
    .limit(1);

  return current ?? null;
}

/** Writes the item's new title and place in one update with one bump; a move renumbers both slots.
 * The item is always written, so a refused edit never reaches here to leave a renumbering. */
async function writeEdit(
  trx: Transaction,
  current: PlannedItem,
  { title, servings, move }: { title?: string; servings?: number; move?: PlannedItemMove }
): Promise<PlannedItem> {
  const itemId = current.id;
  const guard = eq(plannedItems.id, itemId);
  const written = {
    ...(title === undefined ? {} : { title }),
    ...(servings === undefined ? {} : { servings }),
    updatedAt: new Date(),
    version: sql`${plannedItems.version} + 1`,
  };

  if (!move) {
    const [row] = await trx.update(plannedItems).set(written).where(guard).returning();

    return writtenRow(row);
  }

  const { date: targetDate, slot: targetSlot, index: targetIndex } = move;
  const sourceItems = await trx
    .select()
    .from(plannedItems)
    .where(
      and(
        eq(plannedItems.householdId, current.householdId),
        eq(plannedItems.date, current.date),
        eq(plannedItems.slot, current.slot)
      )
    )
    .orderBy(asc(plannedItems.sortOrder));

  const sameSlot = current.date === targetDate && current.slot === targetSlot;
  const targetItems = sameSlot
    ? sourceItems
    : await trx
        .select()
        .from(plannedItems)
        .where(
          and(
            eq(plannedItems.householdId, current.householdId),
            eq(plannedItems.date, targetDate),
            eq(plannedItems.slot, targetSlot)
          )
        )
        .orderBy(asc(plannedItems.sortOrder));

  const sourceWithout = sourceItems.filter((item) => item.id !== itemId);
  const nextTargetItems = sameSlot ? [...sourceWithout] : [...targetItems];
  const clampedIndex = Math.max(
    0,
    Math.min(targetIndex ?? nextTargetItems.length, nextTargetItems.length)
  );

  nextTargetItems.splice(clampedIndex, 0, { ...current, date: targetDate, slot: targetSlot });

  if (!sameSlot) {
    for (let i = 0; i < sourceWithout.length; i += 1) {
      const item = sourceWithout[i];

      if (!item) continue;

      await trx
        .update(plannedItems)
        .set({ sortOrder: i, updatedAt: new Date() })
        .where(eq(plannedItems.id, item.id))
        .returning();
    }
  }

  let moved: PlannedItem | null = null;

  for (let i = 0; i < nextTargetItems.length; i += 1) {
    const item = nextTargetItems[i];

    if (!item) continue;
    const isMoved = item.id === itemId;
    // Only the moved plan's version moves: slot-mates' order changes, they were not written.
    const [row] = await trx
      .update(plannedItems)
      .set(
        isMoved
          ? { ...written, sortOrder: i, date: targetDate, slot: targetSlot }
          : { sortOrder: i, updatedAt: new Date() }
      )
      .where(isMoved ? guard : eq(plannedItems.id, item.id))
      .returning();

    if (row && isMoved) {
      moved = row;
    }
  }

  return writtenRow(moved);
}

// The row is locked, so a missing one is a broken invariant: throwing rolls the transaction back.
function writtenRow(row: PlannedItem | null | undefined): PlannedItem {
  if (!row) throw new Error("Locked planned item was not written");

  return row;
}

export async function moveItem(
  householdId: string,
  itemId: string,
  targetDate: string,
  targetSlot: PlannedItemSlot,
  /** Undefined: last in the target slot. */
  targetIndex: number | undefined,
  version?: number
): Promise<MutationOutcome<PlannedItem>> {
  return await db.transaction(async (trx) => {
    const current = await selectCurrent(trx, itemId, householdId, version);

    if (!current) return staleOutcome();

    const move = { date: targetDate, slot: targetSlot, index: targetIndex };

    return appliedOutcome(await writeEdit(trx, current, { move }));
  });
}

/** Title, servings, date and slot under one version check; nothing to change writes nothing. New
 * servings take the meal's groceries along, in the same transaction. */
export async function editPlannedItem(
  householdId: string,
  itemId: string,
  edit: PlannedItemEdit,
  version: number,
  userId: string,
  /** What the meal's groceries are, for a new line its servings may need. */
  foods?: MealFoods
): Promise<MutationOutcome<PlannedItem & { groceries: FollowedGroceries | null }>> {
  const { servings } = edit;

  return await db.transaction(async (trx) => {
    if (servings !== undefined) await lockPlanAndGroceries(trx, householdId, [itemId]);
    const current = await selectCurrent(trx, itemId, householdId, version);

    if (!current) return staleOutcome();

    const move = plannedItemEditTarget(current, edit);

    if (!move && edit.title === undefined && servings === undefined) {
      return appliedOutcome({ ...current, groceries: null });
    }

    const follows = servings !== undefined && servings !== current.servings;
    const item = await writeEdit(trx, current, { title: edit.title, servings, move });

    return appliedOutcome({
      ...item,
      groceries: follows
        ? await followMealTx(trx, householdId, itemId, servings, userId, foods)
        : null,
    });
  });
}

/** The households whose plan has an entry planned as one of these recipes. */
export async function listPlansNaming(recipeIds: string[]): Promise<string[]> {
  if (recipeIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ householdId: plannedItems.householdId })
    .from(plannedItems)
    .where(and(eq(plannedItems.itemType, "recipe"), inArray(plannedItems.recipeId, recipeIds)));

  return rows.map((row) => row.householdId);
}

/** The household whose plan the entry is on; null once it is gone. */
export async function getPlannedItemHouseholdId(itemId: string): Promise<string | null> {
  const [row] = await db
    .select({ householdId: plannedItems.householdId })
    .from(plannedItems)
    .where(eq(plannedItems.id, itemId))
    .limit(1);

  return row?.householdId ?? null;
}

/** Whether the household's plan entry exists; another household's is refused. */
export async function ownPlannedItemExists(householdId: string, itemId: string): Promise<boolean> {
  return (await ownRowIds(plannedItems, householdId, [itemId])).size > 0;
}

/**
 * Every plan entry for these recipes, in any household but `except`, becomes a note, loses its links
 * and leaves its groceries as they are; the caller holds the lists of those plans (`lockListsPlanning`),
 * then the recipes' row locks, so none is planned meanwhile.
 */
export async function turnPlannedRecipesIntoNotes(
  trx: Transaction,
  recipeIds: string[],
  except: string | null
): Promise<{ notes: PlannedItem[]; removedShareLinks: RemovedShareLink[] }> {
  if (recipeIds.length === 0) return { notes: [], removedShareLinks: [] };

  const entries = and(
    inArray(plannedItems.recipeId, recipeIds),
    except ? ne(plannedItems.householdId, except) : undefined
  );
  // Links before entries, the order `deletePlannedItem` takes them in, so the two never deadlock.
  const removedShareLinks = await deletePlannedItemShareLinks(trx, entries);
  const notes = await trx
    .update(plannedItems)
    .set({
      itemType: "note",
      // A recipe entry showed the recipe's name and takes it; a note keeps a title of its own.
      title: sql`CASE WHEN ${plannedItems.itemType} = 'recipe' THEN ${recipes.name}
        ELSE COALESCE(NULLIF(${plannedItems.title}, ''), ${recipes.name}) END`,
      recipeId: null,
      servings: null,
      updatedAt: new Date(),
      version: sql`${plannedItems.version} + 1`,
    })
    .from(recipes)
    .where(and(eq(plannedItems.recipeId, recipes.id), entries))
    .returning(getTableColumns(plannedItems));

  await endMealShares(
    trx,
    notes.map((note) => note.id)
  );

  return { notes, removedShareLinks };
}
