import type { SQL } from "drizzle-orm";
import { and, asc, desc, eq, inArray, notInArray, notLike, sql } from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";
import z from "zod";

import type { Db, DbTransaction } from "@norish/db/drizzle";
import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import type { PantryEntryEdit, PantryFoldEntry } from "@norish/shared/lib/pantry";
import { db, holdLock } from "@norish/db/drizzle";
import {
  households,
  ingredientAliases,
  ingredients,
  pantryIngredients,
  recipeIngredientFoods,
  recipeIngredients,
  recipes,
} from "@norish/db/schema";
import { PantryIngredientSelectSchema, PantrySuggestionSchema } from "@norish/shared/contracts/zod";
import { dateKey } from "@norish/shared/lib/helpers";
import {
  foldPantryAdd,
  foldPantryEdit,
  foldPantryEntries,
  foldPantryUseUp,
} from "@norish/shared/lib/pantry";

import type { MutationOutcome } from "./mutation-outcomes";
import { isAnyOf } from "./array-params";
import { assertOwnReferences, householdRow, ownRowIds } from "./household-rows";
import { inCatalogue } from "./household-scope";
import { findLocaleNames } from "./ingredient-aliases";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import { coveredCte } from "./pantry-coverage";

const qb = new QueryBuilder();
const walkStart = alias(ingredients, "walk_start");
const walkParent = alias(ingredients, "walk_parent");
const PantryIngredientsSchema = z.array(PantryIngredientSelectSchema);

/** One household's Pantry rows as read, with each Ingredient's spelling in every language. */
async function parsePantryIngredients(
  rows: Array<{ ingredientId: string; householdId: string }>,
  tx: Db = db
): Promise<PantryIngredientDto[]> {
  const [first] = rows;
  const localeNames = first
    ? await findLocaleNames(
        first.householdId,
        rows.map((row) => row.ingredientId),
        tx
      )
    : new Map();
  const parsed = PantryIngredientsSchema.safeParse(
    rows.map((row) => ({ ...row, localeNames: localeNames.get(row.ingredientId) ?? {} }))
  );

  if (!parsed.success) throw new Error("Failed to parse pantry ingredients");

  return parsed.data;
}

/**
 * Every read of the Pantry: the row, plus the name of the Ingredient it
 * points at and that Ingredient's ancestors. A Pantry Ingredient holds no name of its own; whatever condition
 * follows is the reader's.
 */
function selectPantry(tx: Db = db) {
  return tx
    .select({
      id: pantryIngredients.id,
      householdId: pantryIngredients.householdId,
      userId: pantryIngredients.userId,
      ingredientId: pantryIngredients.ingredientId,
      amount: pantryIngredients.amount,
      unit: pantryIngredients.unit,
      expiryDate: pantryIngredients.expiryDate,
      runOut: pantryIngredients.runOut,
      version: pantryIngredients.version,
      name: ingredients.name,
      ancestorIds: sql<string[]>`(
        with recursive up(ancestor, depth) as (
          select ${walkStart.parentId}, 1 from ${ingredients} as ${walkStart}
          where ${walkStart.id} = ${pantryIngredients.ingredientId}
            and ${walkStart.parentId} is not null
          union all
          select ${walkParent.parentId}, up.depth + 1 from up
          join ${ingredients} as ${walkParent} on ${walkParent.id} = up.ancestor
          where ${walkParent.parentId} is not null and up.depth < 32
        )
        select coalesce(array_agg(ancestor::text order by depth), '{}'::text[]) from up
      )`,
    })
    .from(pantryIngredients)
    .innerJoin(ingredients, eq(ingredients.id, pantryIngredients.ingredientId));
}

/** The one Pantry Ingredient a condition names, or null where it names none. */
async function findOnePantryIngredient(
  where: SQL | undefined,
  tx: Db = db
): Promise<PantryIngredientDto | null> {
  const [row] = await selectPantry(tx).where(where).limit(1);

  if (!row) return null;

  return (await parsePantryIngredients([row], tx))[0] ?? null;
}

/** The household's Pantry, ordered by name. */
export async function listPantryIngredientsByHousehold(
  householdId: string
): Promise<PantryIngredientDto[]> {
  const rows = await selectPantry()
    .where(eq(pantryIngredients.householdId, householdId))
    .orderBy(asc(sql`lower(${ingredients.name})`), asc(pantryIngredients.createdAt));

  return await parsePantryIngredients(rows);
}

/** The household's Pantry Ingredient of an Ingredient, if it has one. */
export async function findPantryIngredientInHousehold(
  householdId: string,
  ingredientId: string,
  tx: Db = db
): Promise<PantryIngredientDto | null> {
  return findOnePantryIngredient(
    and(
      eq(pantryIngredients.householdId, householdId),
      eq(pantryIngredients.ingredientId, ingredientId)
    ),
    tx
  );
}

/** Lock an Ingredient's Pantry rows until the transaction ends; follow `lockPantryWriteTx` order. */
export async function lockPantryFood(tx: DbTransaction, ingredientId: string): Promise<void> {
  await holdLock(tx, `pantry:${ingredientId}`);
}

/**
 * Lock Pantry foods in ascending id order in one call; callers hold `households` and `ingredients`
 * locks first (global order: households -> ingredient-tree -> ingredients -> pantry:<food>).
 */
export async function lockPantryFoods(
  tx: DbTransaction,
  ingredientIds: readonly string[]
): Promise<void> {
  const sorted = [...new Set(ingredientIds)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const ingredientId of sorted) {
    await lockPantryFood(tx, ingredientId);
  }
}

/** Lock the household (`FOR KEY SHARE`), foods (`FOR KEY SHARE`), then `pantry:<food>` in order. */
export async function lockPantryWriteTx(
  tx: DbTransaction,
  householdId: string,
  ingredientIds: readonly string[]
): Promise<void> {
  await tx
    .select({ id: households.id })
    .from(households)
    .where(eq(households.id, householdId))
    .for("key share");
  const ids = [...new Set(ingredientIds)];

  if (ids.length > 0) {
    await tx
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(isAnyOf(ingredients.id, ids, "uuid"))
      .orderBy(asc(ingredients.id))
      .for("key share");
  }
  await lockPantryFoods(tx, ids);
}

const pantryFoldColumns = {
  id: pantryIngredients.id,
  householdId: pantryIngredients.householdId,
  userId: pantryIngredients.userId,
  ingredientId: pantryIngredients.ingredientId,
  ingredientAliasId: pantryIngredients.ingredientAliasId,
  amount: pantryIngredients.amount,
  unit: pantryIngredients.unit,
  expiryDate: pantryIngredients.expiryDate,
  runOut: pantryIngredients.runOut,
};

/** One Pantry row as moves and folding read it. */
export interface PantryMoveRow {
  id: string;
  householdId: string;
  userId: string | null;
  ingredientId: string;
  ingredientAliasId: string | null;
  amount: string | null;
  unit: string | null;
  expiryDate: string | null;
  runOut: boolean;
}

const toNumeric = (amount: number | null): string | null =>
  amount === null ? null : String(amount);

const toFoldEntry = (row: {
  id: string;
  amount: string | null;
  unit: string | null;
  expiryDate: string | null;
  runOut: boolean;
}): PantryFoldEntry => ({
  id: row.id,
  amount: row.amount === null ? null : Number(row.amount),
  unit: row.unit,
  expiryDate: row.expiryDate,
  runOut: row.runOut,
});

/** Read all Pantry rows of one household and food, oldest first, for folding. */
async function readPantryFoodEntriesTx(
  tx: DbTransaction,
  householdId: string,
  ingredientId: string
): Promise<PantryFoldEntry[]> {
  const rows = await tx
    .select({
      id: pantryIngredients.id,
      amount: pantryIngredients.amount,
      unit: pantryIngredients.unit,
      expiryDate: pantryIngredients.expiryDate,
      runOut: pantryIngredients.runOut,
    })
    .from(pantryIngredients)
    .where(
      and(
        eq(pantryIngredients.householdId, householdId),
        eq(pantryIngredients.ingredientId, ingredientId)
      )
    )
    .orderBy(asc(pantryIngredients.createdAt), asc(pantryIngredients.id));

  return rows.map(toFoldEntry);
}

const ENTRY_MOVED = Symbol("pantry-entry-moved");
const ENTRY_LOCK_ATTEMPTS = 5;

/** Run `work` with the entry's household and food locked; retries in a fresh tx if a move ran first. */
async function withLockedPantryEntry<T>(
  householdId: string,
  id: string,
  work: (tx: DbTransaction, entry: { ingredientId: string; version: number } | null) => Promise<T>
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const result = await db.transaction(async (tx) => {
      await tx
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, householdId))
        .for("key share");
      const [initial] = await tx
        .select({
          ingredientId: pantryIngredients.ingredientId,
          version: pantryIngredients.version,
        })
        .from(pantryIngredients)
        .where(householdRow(pantryIngredients, householdId, id));

      if (!initial) return await work(tx, null);

      await tx
        .select({ id: ingredients.id })
        .from(ingredients)
        .where(eq(ingredients.id, initial.ingredientId))
        .for("key share");
      await lockPantryFood(tx, initial.ingredientId);

      const [settled] = await tx
        .select({
          ingredientId: pantryIngredients.ingredientId,
          version: pantryIngredients.version,
        })
        .from(pantryIngredients)
        .where(householdRow(pantryIngredients, householdId, id));

      if (!settled) return await work(tx, null);
      if (settled.ingredientId !== initial.ingredientId) return ENTRY_MOVED;

      return await work(tx, settled);
    });

    if (result !== ENTRY_MOVED) return result;
    if (attempt >= ENTRY_LOCK_ATTEMPTS) {
      throw new Error("Pantry entry kept moving while it was locked");
    }
  }
}

/** One entry to add to the Pantry. */
export interface PantryAddInput {
  id: string;
  ingredientAliasId: string | null;
  ingredientId: string;
  amount?: number | null;
  unit?: string | null;
  expiryDate?: string | null;
}

/** A Pantry entry put in, and whether it created a row, folded into an existing one, or left it untouched. */
export interface PantryAdded {
  item: PantryIngredientDto;
  created: boolean;
  updated: boolean;
}

/** Put entries in the Pantry by the folding rule, all or none, under `lockPantryWriteTx`. */
export async function addPantryIngredients(
  items: PantryAddInput[],
  owner: { userId: string; householdId: string; today?: string }
): Promise<PantryAdded[]> {
  if (items.length === 0) return [];
  const today = owner.today ?? dateKey(new Date());

  return await db.transaction(async (tx) => {
    const foods = [...new Set(items.map((item) => item.ingredientId))];

    await lockPantryWriteTx(tx, owner.householdId, foods);
    await assertOwnReferences(
      owner.householdId,
      {
        ingredientIds: foods,
        ingredientAliasIds: items.map((item) => item.ingredientAliasId),
      },
      tx
    );

    const added: PantryAdded[] = [];

    for (const input of items) {
      const existing = await readPantryFoodEntriesTx(tx, owner.householdId, input.ingredientId);
      const plan = foldPantryAdd(
        existing,
        {
          id: input.id,
          amount: input.amount ?? null,
          unit: input.unit ?? null,
          expiryDate: input.expiryDate ?? null,
        },
        today
      );

      if (plan.action === "noop") {
        const held = await findPantryIngredient(plan.entryId, owner.householdId, tx);

        if (!held) throw new Error("Failed to read existing pantry ingredient");
        added.push({ item: held, created: false, updated: false });
        continue;
      }

      if (plan.action === "update") {
        if (plan.deleteIds.length > 0) {
          await tx
            .delete(pantryIngredients)
            .where(
              and(
                eq(pantryIngredients.householdId, owner.householdId),
                inArray(pantryIngredients.id, plan.deleteIds)
              )
            );
        }
        await tx
          .update(pantryIngredients)
          .set({
            amount: toNumeric(plan.fields.amount),
            unit: plan.fields.unit,
            expiryDate: plan.fields.expiryDate,
            runOut: plan.fields.runOut,
            version: sql`${pantryIngredients.version} + 1`,
            updatedAt: new Date(),
          })
          .where(householdRow(pantryIngredients, owner.householdId, plan.entryId));

        const item = await findPantryIngredient(plan.entryId, owner.householdId, tx);

        if (!item) throw new Error("Failed to update pantry ingredient");
        added.push({ item, created: false, updated: true });
        continue;
      }

      const [row] = await tx
        .insert(pantryIngredients)
        .values({
          id: plan.entryId,
          householdId: owner.householdId,
          userId: owner.userId,
          ingredientId: input.ingredientId,
          ingredientAliasId: input.ingredientAliasId,
          amount: toNumeric(plan.fields.amount),
          unit: plan.fields.unit,
          expiryDate: plan.fields.expiryDate,
          runOut: plan.fields.runOut,
        })
        .returning({ id: pantryIngredients.id });
      const item = row && (await findPantryIngredient(row.id, owner.householdId, tx));

      if (!item) throw new Error("Failed to create pantry ingredient");

      added.push({ item, created: true, updated: false });
    }

    return added;
  });
}

/** Result of editing one Pantry entry; `removedId` is set when the edit folded into a sibling. */
export interface PantryEdited {
  item: PantryIngredientDto;
  removedId: string | null;
}

/**
 * Edit one Pantry entry under `lockPantryFood` by the folding rule.
 * Stale when `version` no longer matches (or the entry is gone).
 */
export async function editPantryIngredient(
  id: string,
  householdId: string,
  edit: PantryEntryEdit,
  version?: number
): Promise<MutationOutcome<PantryEdited>> {
  return await withLockedPantryEntry(householdId, id, async (tx, locked) => {
    if (!locked || (version !== undefined && locked.version !== version)) {
      return staleOutcome();
    }

    const entries = await readPantryFoodEntriesTx(tx, householdId, locked.ingredientId);
    const plan = foldPantryEdit(entries, id, edit);

    if (plan.action === "notFound") return staleOutcome();

    if (plan.action === "update") {
      if (plan.removeId) {
        await tx
          .delete(pantryIngredients)
          .where(householdRow(pantryIngredients, householdId, plan.removeId));
      }
      await tx
        .update(pantryIngredients)
        .set({
          amount: toNumeric(plan.fields.amount),
          unit: plan.fields.unit,
          expiryDate: plan.fields.expiryDate,
          runOut: plan.fields.runOut,
          version: sql`${pantryIngredients.version} + 1`,
          updatedAt: new Date(),
        })
        .where(householdRow(pantryIngredients, householdId, plan.entryId));
    }

    const item = await findPantryIngredient(plan.entryId, householdId, tx);

    if (!item) throw new Error("Failed to read edited pantry ingredient");

    return appliedOutcome({
      item,
      removedId: plan.action === "update" ? plan.removeId : null,
    });
  });
}

/** Outcome of using up (or throwing away) one Pantry entry. */
export type PantryUsedUp =
  | { action: "noop" }
  | { action: "deleted"; removedId: string }
  | { action: "runOut"; item: PantryIngredientDto };

/**
 * Use up one Pantry entry under `lockPantryFood`: removes it when another active entry remains,
 * or turns it into the food's run-out entry when it was the last.
 */
export async function useUpPantryIngredient(
  id: string,
  householdId: string
): Promise<PantryUsedUp> {
  return await withLockedPantryEntry(householdId, id, async (tx, locked) => {
    if (!locked) return { action: "noop" };

    const entries = await readPantryFoodEntriesTx(tx, householdId, locked.ingredientId);
    const plan = foldPantryUseUp(entries, id);

    if (plan.action === "noop") return { action: "noop" };

    if (plan.action === "delete") {
      await tx
        .delete(pantryIngredients)
        .where(householdRow(pantryIngredients, householdId, plan.entryId));

      return { action: "deleted", removedId: plan.entryId };
    }

    await tx
      .update(pantryIngredients)
      .set({
        amount: toNumeric(plan.fields.amount),
        unit: plan.fields.unit,
        expiryDate: plan.fields.expiryDate,
        runOut: plan.fields.runOut,
        version: sql`${pantryIngredients.version} + 1`,
        updatedAt: new Date(),
      })
      .where(householdRow(pantryIngredients, householdId, plan.entryId));

    const item = await findPantryIngredient(plan.entryId, householdId, tx);

    if (!item) throw new Error("Failed to read run-out pantry ingredient");

    return { action: "runOut", item };
  });
}

/** Remove a food from the Pantry under `lockPantryWriteTx`: all of its entries in the household go. */
export async function removePantryFood(
  ingredientId: string,
  householdId: string
): Promise<string[]> {
  return await db.transaction(async (tx) => {
    await lockPantryWriteTx(tx, householdId, [ingredientId]);
    const deleted = await tx
      .delete(pantryIngredients)
      .where(
        and(
          eq(pantryIngredients.householdId, householdId),
          eq(pantryIngredients.ingredientId, ingredientId)
        )
      )
      .returning({ id: pantryIngredients.id });

    return deleted.map((row) => row.id);
  });
}

/** Read Pantry rows matching `where`, oldest first, for a move or split. */
export async function readPantryMoveRowsTx(
  tx: DbTransaction,
  where: SQL | undefined
): Promise<PantryMoveRow[]> {
  return await tx
    .select(pantryFoldColumns)
    .from(pantryIngredients)
    .where(where)
    .orderBy(asc(pantryIngredients.createdAt), asc(pantryIngredients.id));
}

/**
 * Move Pantry rows to each row's destination `(householdId, ingredientId)`, folding into whatever
 * entries the destination already holds (ADR-0036). Caller holds `lockPantryFoods` on all involved foods.
 */
export async function movePantryRowsTx(
  tx: DbTransaction,
  incomingRows: readonly PantryMoveRow[],
  destination: (row: PantryMoveRow) => {
    householdId: string;
    ingredientId: string;
    ingredientAliasId?: string | null;
  }
): Promise<void> {
  if (incomingRows.length === 0) return;

  const groups = new Map<
    string,
    {
      destHouseholdId: string;
      destIngredientId: string;
      rows: PantryMoveRow[];
    }
  >();

  for (const row of incomingRows) {
    const dest = destination(row);
    const key = `${dest.householdId}\0${dest.ingredientId}`;
    const group = groups.get(key) ?? {
      destHouseholdId: dest.householdId,
      destIngredientId: dest.ingredientId,
      rows: [],
    };

    group.rows.push(row);
    groups.set(key, group);
  }

  for (const { destHouseholdId, destIngredientId, rows } of groups.values()) {
    const incomingIds = rows.map((row) => row.id);
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const targetRows = await tx
      .select(pantryFoldColumns)
      .from(pantryIngredients)
      .where(
        and(
          eq(pantryIngredients.householdId, destHouseholdId),
          eq(pantryIngredients.ingredientId, destIngredientId),
          notInArray(pantryIngredients.id, incomingIds)
        )
      )
      .orderBy(asc(pantryIngredients.createdAt), asc(pantryIngredients.id));

    const plan = foldPantryEntries(targetRows.map(toFoldEntry), rows.map(toFoldEntry));
    const toDelete = [...plan.deleteTargetIds, ...plan.deleteIncomingIds];

    if (toDelete.length > 0) {
      await tx.delete(pantryIngredients).where(inArray(pantryIngredients.id, toDelete));
    }

    for (const update of plan.updated) {
      const dest = update.source === "incoming" ? destination(rowById.get(update.id)!) : null;

      await tx
        .update(pantryIngredients)
        .set({
          ...(dest
            ? {
                householdId: dest.householdId,
                ingredientId: dest.ingredientId,
                ...(dest.ingredientAliasId !== undefined
                  ? { ingredientAliasId: dest.ingredientAliasId }
                  : {}),
              }
            : {}),
          amount: toNumeric(update.fields.amount),
          unit: update.fields.unit,
          expiryDate: update.fields.expiryDate,
          runOut: update.fields.runOut,
          version: sql`${pantryIngredients.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(pantryIngredients.id, update.id));
    }

    for (const kept of plan.keptIncoming) {
      const dest = destination(rowById.get(kept.id)!);

      await tx
        .update(pantryIngredients)
        .set({
          householdId: dest.householdId,
          ingredientId: dest.ingredientId,
          ...(dest.ingredientAliasId !== undefined
            ? { ingredientAliasId: dest.ingredientAliasId }
            : {}),
          unit: kept.fields.unit,
          expiryDate: kept.fields.expiryDate,
          runOut: kept.fields.runOut,
        })
        .where(eq(pantryIngredients.id, kept.id));
    }
  }
}

/** Read rows matching `where` and move them by `destination`, folding at the destination. */
export async function movePantryRowsByConditionTx(
  tx: DbTransaction,
  where: SQL | undefined,
  destination: (row: PantryMoveRow) => {
    householdId: string;
    ingredientId: string;
    ingredientAliasId?: string | null;
  }
): Promise<void> {
  const rows = await readPantryMoveRowsTx(tx, where);

  await movePantryRowsTx(tx, rows, destination);
}

/**
 * Copy Pantry rows from a split food into one target food, folding per household into whatever
 * entries that food already holds (ADR-0036). Caller holds `lockPantryFood` on `target.ingredientId`.
 */
export async function copyPantryRowsIntoFoodTx(
  tx: DbTransaction,
  sourceRows: readonly PantryMoveRow[],
  target: { ingredientId: string; ingredientAliasId: string | null }
): Promise<void> {
  if (sourceRows.length === 0) return;

  const byHousehold = new Map<string, PantryMoveRow[]>();

  for (const row of sourceRows) {
    const list = byHousehold.get(row.householdId) ?? [];

    list.push(row);
    byHousehold.set(row.householdId, list);
  }

  for (const [householdId, rows] of byHousehold) {
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const targetRows = await tx
      .select(pantryFoldColumns)
      .from(pantryIngredients)
      .where(
        and(
          eq(pantryIngredients.householdId, householdId),
          eq(pantryIngredients.ingredientId, target.ingredientId)
        )
      )
      .orderBy(asc(pantryIngredients.createdAt), asc(pantryIngredients.id));

    const plan = foldPantryEntries(targetRows.map(toFoldEntry), rows.map(toFoldEntry));

    if (plan.deleteTargetIds.length > 0) {
      await tx.delete(pantryIngredients).where(inArray(pantryIngredients.id, plan.deleteTargetIds));
    }

    const toInsert: Array<typeof pantryIngredients.$inferInsert> = [];

    for (const update of plan.updated) {
      if (update.source === "target") {
        await tx
          .update(pantryIngredients)
          .set({
            amount: toNumeric(update.fields.amount),
            unit: update.fields.unit,
            expiryDate: update.fields.expiryDate,
            runOut: update.fields.runOut,
            version: sql`${pantryIngredients.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(pantryIngredients.id, update.id));
      } else {
        const source = rowById.get(update.id)!;

        toInsert.push({
          householdId,
          userId: source.userId,
          ingredientId: target.ingredientId,
          ingredientAliasId: target.ingredientAliasId,
          amount: toNumeric(update.fields.amount),
          unit: update.fields.unit,
          expiryDate: update.fields.expiryDate,
          runOut: update.fields.runOut,
        });
      }
    }

    for (const kept of plan.keptIncoming) {
      const source = rowById.get(kept.id)!;

      toInsert.push({
        householdId,
        userId: source.userId,
        ingredientId: target.ingredientId,
        ingredientAliasId: target.ingredientAliasId,
        amount: toNumeric(kept.fields.amount),
        unit: kept.fields.unit,
        expiryDate: kept.fields.expiryDate,
        runOut: kept.fields.runOut,
      });
    }

    if (toInsert.length > 0) {
      await tx.insert(pantryIngredients).values(toInsert);
    }
  }
}

/** One of the household's Pantry Ingredients with its name. */
async function findPantryIngredient(
  id: string,
  householdId: string,
  tx: Db = db
): Promise<PantryIngredientDto | null> {
  return findOnePantryIngredient(householdRow(pantryIngredients, householdId, id), tx);
}

/** Whether the household's Pantry Ingredient exists; another household's is refused. */
export async function ownPantryIngredientExists(householdId: string, id: string): Promise<boolean> {
  return (await ownRowIds(pantryIngredients, householdId, [id])).size > 0;
}

/**
 * Take one entry out of the Pantry under `lockPantryFood`. The Ingredient stays:
 * it is not the household's to delete.
 */
export async function deletePantryIngredient(id: string, householdId: string): Promise<boolean> {
  return await withLockedPantryEntry(householdId, id, async (tx, locked) => {
    if (!locked) return false;

    const deleted = await tx
      .delete(pantryIngredients)
      .where(householdRow(pantryIngredients, householdId, id))
      .returning({ id: pantryIngredients.id });

    return deleted.length > 0;
  });
}

/**
 * A picked food as a Pantry Ingredient points at it: the Ingredient and its
 * own spelling, the alias written as its name, else its oldest. Null where
 * the Ingredient is gone; a null alias where it has no spelling at all, as
 * only a row from before the catalogue lacks.
 */
export async function findIngredientOwnSpelling(
  householdId: string,
  ingredientId: string
): Promise<{ ingredientId: string; ingredientAliasId: string | null } | null> {
  const ownSpelling = qb
    .select({ id: ingredientAliases.id })
    .from(ingredientAliases)
    .where(
      and(
        eq(ingredientAliases.ingredientId, ingredients.id),
        inCatalogue(ingredientAliases.householdId, householdId)
      )
    )
    .orderBy(
      desc(sql`lower(${ingredientAliases.text}) = lower(${ingredients.name})`),
      asc(ingredientAliases.createdAt)
    )
    .limit(1)
    .as("own_spelling");
  const [row] = await db
    .select({ ingredientId: ingredients.id, ingredientAliasId: ownSpelling.id })
    .from(ingredients)
    .leftJoinLateral(ownSpelling, sql`true`)
    .where(
      and(eq(ingredients.id, ingredientId), inCatalogue(ingredients.householdId, householdId))
    );

  return row ?? null;
}

/** How many foods "From your recipes" offers at most. */
const SUGGESTION_LIMIT = 36;

const PantrySuggestionsSchema = z.array(PantrySuggestionSchema);

/**
 * The foods the household's own recipes use most, for an empty Pantry to
 * start from: each food named by the lines of the household's recipes,
 * ranked by how many of those recipes name it, a recipe counting once per
 * food. Lines that name no food (a heading, a link to another recipe) never
 * count, and a food the Pantry covers (the same Ingredient, or a kept kind
 * of it) is left out.
 */
export async function listPantrySuggestions(householdId: string): Promise<PantrySuggestionDto[]> {
  // No recursive CTE in the builder: the Pantry's walk is SQL over the schema inside a `$with`.
  const covered = db
    .$with("covered_foods", { coveredId: sql<string>`covered_id`.as("covered_id") })
    .as(
      sql`with recursive ${coveredCte(householdId)} select ingredient_id as covered_id from covered`
    );
  const used = db.$with("used").as(
    db
      .select({
        ingredientId: ingredientAliases.ingredientId,
        recipeCount: sql<number>`count(distinct ${recipes.id})::int`.as("recipe_count"),
      })
      .from(recipes)
      .innerJoin(recipeIngredients, eq(recipeIngredients.recipeId, recipes.id))
      .innerJoin(
        recipeIngredientFoods,
        eq(recipeIngredientFoods.recipeIngredientId, recipeIngredients.id)
      )
      .innerJoin(
        ingredientAliases,
        eq(ingredientAliases.id, recipeIngredientFoods.ingredientAliasId)
      )
      .where(
        and(
          eq(recipes.householdId, householdId),
          notLike(sql`ltrim(${recipeIngredients.name})`, "#%"),
          sql`position('(id:' in ${recipeIngredients.name}) = 0`
        )
      )
      .groupBy(ingredientAliases.ingredientId)
  );
  const rows = await db
    .with(covered, used)
    .select({ ingredientId: ingredients.id, name: ingredients.name, recipeCount: used.recipeCount })
    .from(used)
    .innerJoin(ingredients, eq(ingredients.id, used.ingredientId))
    .where(notInArray(used.ingredientId, db.select({ id: covered.coveredId }).from(covered)))
    .orderBy(desc(used.recipeCount), asc(sql`lower(${ingredients.name})`))
    .limit(SUGGESTION_LIMIT);
  const localeNames = await findLocaleNames(
    householdId,
    rows.map((row) => row.ingredientId)
  );
  const parsed = PantrySuggestionsSchema.safeParse(
    rows.map((row) => ({ ...row, localeNames: localeNames.get(row.ingredientId) ?? {} }))
  );

  if (!parsed.success) throw new Error("Failed to parse pantry suggestions");

  return parsed.data;
}
