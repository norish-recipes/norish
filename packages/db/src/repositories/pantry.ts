import type { SQL } from "drizzle-orm";
import { and, asc, desc, eq, inArray, notInArray, notLike, sql } from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";
import z from "zod";

import type { Db, DbTransaction } from "@norish/db/drizzle";
import type {
  PantryFoodSaveInput,
  PantryIngredientDto,
  PantrySuggestionDto,
} from "@norish/shared/contracts";
import type { PantryEntryFields, PantryFoldEntry, PantryStock } from "@norish/shared/lib/pantry";
import { db, holdLock } from "@norish/db/drizzle";
import {
  ingredientAliases,
  ingredients,
  pantryIngredients,
  recipeIngredientFoods,
  recipeIngredients,
  recipes,
} from "@norish/db/schema";
import { PantryIngredientSelectSchema, PantrySuggestionSchema } from "@norish/shared/contracts/zod";
import {
  foldPantryAdd,
  foldPantryEntries,
  foldPantrySave,
  pantrySaveIds,
  pantryStock,
} from "@norish/shared/lib/pantry";

import type { PackSize } from "./barcodes";
import type { MutationOutcome } from "./mutation-outcomes";
import { teachBarcodeTx } from "./barcodes";
import { assertOwnReferences, householdRow, householdRows, ownRowIds } from "./household-rows";
import { inCatalogue } from "./household-scope";
import { KIND_DEPTH_MAX } from "./ingredient-kinds";
import { findLocaleNames } from "./ingredient-locale-names";
import { shareTree } from "./ingredient-tree-lock";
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
          where ${walkParent.parentId} is not null and up.depth < ${KIND_DEPTH_MAX}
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
  householdId: string,
  tx: Db = db
): Promise<PantryIngredientDto[]> {
  const rows = await selectPantry(tx)
    .where(eq(pantryIngredients.householdId, householdId))
    .orderBy(asc(sql`lower(${ingredients.name})`), asc(pantryIngredients.createdAt));

  return await parsePantryIngredients(rows, tx);
}

/** What every Pantry write takes: the tree shared, then each food, sorted, so writes on one food
 * wait for each other and fold. Moves of foods and households hold the tree instead. */
async function lockPantryFoods(tx: DbTransaction, ingredientIds: readonly string[]): Promise<void> {
  const sorted = [...new Set(ingredientIds)].sort((a, b) => a.localeCompare(b));

  await shareTree(tx);
  for (const ingredientId of sorted) {
    await holdLock(tx, `pantry:${ingredientId}`);
  }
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
  version: pantryIngredients.version,
};

/** One Pantry row as moves and folding read it. */
interface PantryMoveRow {
  id: string;
  householdId: string;
  userId: string | null;
  ingredientId: string;
  ingredientAliasId: string | null;
  amount: string | null;
  unit: string | null;
  expiryDate: string | null;
  runOut: boolean;
  version: number;
}

const formatNumericAmount = (amount: number | null): string | null =>
  amount === null ? null : String(amount);

const entryFieldsColumns = (fields: PantryEntryFields) => ({
  amount: formatNumericAmount(fields.amount),
  unit: fields.unit,
  expiryDate: fields.expiryDate,
  runOut: fields.runOut,
});

const entryUpdateSet = (fields: PantryEntryFields) => ({
  ...entryFieldsColumns(fields),
  version: sql`${pantryIngredients.version} + 1`,
  updatedAt: new Date(),
});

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

const entriesOf = (householdId: string, ingredientId: string) =>
  and(
    eq(pantryIngredients.householdId, householdId),
    eq(pantryIngredients.ingredientId, ingredientId)
  );

/** Read all Pantry rows of one household and food, oldest first, for folding. */
async function readPantryFoodEntriesTx(
  tx: DbTransaction,
  householdId: string,
  ingredientId: string
): Promise<PantryFoldEntry[]> {
  const rows = await readPantryMoveRowsTx(tx, entriesOf(householdId, ingredientId));

  return rows.map(toFoldEntry);
}

/** Run `work` with the foods of these entries locked (`lockPantryFoods`): the Ingredient `otherwise`
 * where they are gone, refused where one is another household's. */
async function withLockedPantryFoods<T>(
  householdId: string,
  { entryIds, otherwise }: { entryIds: string[]; otherwise?: string },
  work: (tx: DbTransaction, ingredientIds: string[]) => Promise<T>
): Promise<T> {
  return await db.transaction(async (tx) => {
    // Shared before the read, so the entry stays on the food read here.
    await shareTree(tx);
    await ownRowIds(pantryIngredients, householdId, entryIds, tx);
    const foods = await tx
      .selectDistinct({ ingredientId: pantryIngredients.ingredientId })
      .from(pantryIngredients)
      .where(householdRows(pantryIngredients, householdId, entryIds));
    const ingredientIds =
      foods.length === 0 && otherwise ? [otherwise] : foods.map((food) => food.ingredientId);

    await lockPantryFoods(tx, ingredientIds);

    return await work(tx, ingredientIds);
  });
}

/** One entry to add to the Pantry. */
export interface PantryAddInput extends Partial<PantryStock> {
  id: string;
  ingredientAliasId: string | null;
  ingredientId: string;
}

/** The member adding to their household's Pantry, on their own calendar's date. */
export interface PantryAdder {
  userId: string;
  householdId: string;
  today: string;
}

/** A Pantry entry put in, whether it created a row, folded into an existing one, or left it
 * untouched, and the run-out entries it took the place of. */
export interface PantryAdded {
  item: PantryIngredientDto;
  created: boolean;
  updated: boolean;
  removedIds: string[];
}

/** A scanned pack's code an add teaches its household, and the size the household's first answer gave. */
export interface BarcodeTeaching {
  code: string;
  size: PackSize;
}

/** Put entries in the Pantry by the folding rule, all or none, under `lockPantryFoods`, teaching
 * `barcode` the first entry's food. Sent again, one of their ids is stored already: nothing
 * changes, and the entries they are in are answered. */
export async function addPantryIngredients(
  items: PantryAddInput[],
  owner: PantryAdder,
  barcode?: BarcodeTeaching
): Promise<PantryAdded[]> {
  if (items.length === 0) return [];
  const { today } = owner;

  return await db.transaction(async (tx) => {
    // A spelling moved since it was resolved names its new food; no move passes the shared tree.
    await shareTree(tx);
    const aliasIds = items.flatMap((item) =>
      item.ingredientAliasId ? [item.ingredientAliasId] : []
    );
    const spellingFoods = new Map(
      aliasIds.length === 0
        ? []
        : (
            await tx
              .select({ id: ingredientAliases.id, ingredientId: ingredientAliases.ingredientId })
              .from(ingredientAliases)
              .where(inArray(ingredientAliases.id, aliasIds))
          ).map((row) => [row.id, row.ingredientId])
    );
    const placed = items.map((item) => ({
      ...item,
      ingredientId: spellingFoods.get(item.ingredientAliasId ?? "") ?? item.ingredientId,
    }));
    const foods = [...new Set(placed.map((item) => item.ingredientId))];

    await lockPantryFoods(tx, foods);
    await assertOwnReferences(
      owner.householdId,
      {
        // The food as sent too: a spelling's food never vouches for another household's one.
        ingredientIds: [...foods, ...items.map((item) => item.ingredientId)],
        ingredientAliasIds: items.map((item) => item.ingredientAliasId),
      },
      tx
    );

    const stored = await ownRowIds(
      pantryIngredients,
      owner.householdId,
      items.map((item) => item.id),
      tx
    );
    const sentAgain = stored.size > 0;
    const added: PantryAdded[] = [];
    const [taught] = placed;

    if (barcode && taught && !sentAgain) {
      await teachBarcodeTx(tx, owner.householdId, barcode.code, taught, barcode.size);
    }

    for (const input of placed) {
      const existing = await readPantryFoodEntriesTx(tx, owner.householdId, input.ingredientId);
      // Sent again, its amount is in the entry already and only finds it.
      const stock = { ...pantryStock(input), ...(sentAgain && { amount: null }) };
      const plan = foldPantryAdd(existing, { id: input.id, ...stock }, today);

      if (sentAgain || plan.action === "noop") {
        const entryId = stored.has(input.id) ? input.id : plan.entryId;
        const held = await findPantryIngredient(entryId, owner.householdId, tx);

        if (!held && !sentAgain) throw new Error("Failed to read existing pantry ingredient");
        if (held) added.push({ item: held, created: false, updated: false, removedIds: [] });
        continue;
      }
      const removedIds = plan.deleteIds;

      if (removedIds.length > 0) {
        await tx
          .delete(pantryIngredients)
          .where(householdRows(pantryIngredients, owner.householdId, removedIds));
      }

      if (plan.action === "update") {
        await tx
          .update(pantryIngredients)
          .set(entryUpdateSet(plan.fields))
          .where(householdRow(pantryIngredients, owner.householdId, plan.entryId));

        const item = await findPantryIngredient(plan.entryId, owner.householdId, tx);

        if (!item) throw new Error("Failed to update pantry ingredient");
        added.push({ item, created: false, updated: true, removedIds });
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
          ...entryFieldsColumns(plan.fields),
        })
        .returning({ id: pantryIngredients.id });
      const item = row && (await findPantryIngredient(row.id, owner.householdId, tx));

      if (!item) throw new Error("Failed to create pantry ingredient");

      added.push({ item, created: true, updated: false, removedIds });
    }

    return added;
  });
}

/** What a save left of a food: the entries changed and put in, and those gone. */
interface PantryFoodSaved {
  updated: PantryIngredientDto[];
  added: PantryIngredientDto[];
  removedIds: string[];
}

/** Apply everything a member changed of one food, all or none, by the folding rule and under
 * `lockPantryFoods`. Stale where an entry is no longer as they saw it, or of another food. */
export async function savePantryFood(
  save: PantryFoodSaveInput,
  owner: PantryAdder
): Promise<MutationOutcome<PantryFoodSaved>> {
  const { householdId } = owner;
  const named = { entryIds: pantrySaveIds(save), otherwise: save.restock?.ingredientId };

  return await withLockedPantryFoods(householdId, named, async (tx, foods) => {
    const [ingredientId, another] = foods;

    if (!ingredientId || another) return staleOutcome();
    const rows = await readPantryMoveRowsTx(tx, entriesOf(householdId, ingredientId));
    const plan = foldPantrySave(
      rows.map((row) => ({ ...toFoldEntry(row), version: row.version })),
      save,
      owner.today
    );

    if (!plan) return staleOutcome();
    const { updated, added, removedIds } = plan;

    if (removedIds.length > 0) {
      await tx
        .delete(pantryIngredients)
        .where(householdRows(pantryIngredients, householdId, removedIds));
    }
    for (const { id, fields } of updated) {
      await tx
        .update(pantryIngredients)
        .set(entryUpdateSet(fields))
        .where(householdRow(pantryIngredients, householdId, id));
    }
    if (added.length > 0) {
      // Spelled as the food's oldest entry is, so it moves with it.
      const ingredientAliasId = rows[0]?.ingredientAliasId ?? null;

      await tx.insert(pantryIngredients).values(
        added.map(({ id, fields }) => ({
          id,
          householdId,
          userId: owner.userId,
          ingredientId,
          ingredientAliasId,
          ...entryFieldsColumns(fields),
        }))
      );
    }
    const savedById = new Map(
      (
        await parsePantryIngredients(
          await selectPantry(tx).where(
            householdRows(
              pantryIngredients,
              householdId,
              [...updated, ...added].map(({ id }) => id)
            )
          ),
          tx
        )
      ).map((item) => [item.id, item])
    );
    const itemsOf = (entries: ReadonlyArray<{ id: string }>) =>
      entries.flatMap(({ id }) => savedById.get(id) ?? []);

    return appliedOutcome({ updated: itemsOf(updated), added: itemsOf(added), removedIds });
  });
}

/** Remove every entry of `entryId`'s food from the Pantry, and give their ids, none where the entry
 * is gone already. */
export async function removePantryFood(entryId: string, householdId: string): Promise<string[]> {
  const named = { entryIds: [entryId] };

  return await withLockedPantryFoods(householdId, named, async (tx, [ingredientId]) => {
    // Read again now the food is locked: a restock may have taken the entry's place meanwhile.
    const held = await ownRowIds(pantryIngredients, householdId, [entryId], tx);

    if (!ingredientId || held.size === 0) return [];
    const deleted = await tx
      .delete(pantryIngredients)
      .where(entriesOf(householdId, ingredientId))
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

interface PantryDestination {
  householdId: string;
  ingredientId: string;
  ingredientAliasId?: string | null;
}

const destinationColumns = (dest: PantryDestination) => ({
  householdId: dest.householdId,
  ingredientId: dest.ingredientId,
  ...(dest.ingredientAliasId !== undefined ? { ingredientAliasId: dest.ingredientAliasId } : {}),
});

const copiedEntryInsertRow = (
  source: PantryMoveRow,
  dest: PantryDestination,
  fields: PantryEntryFields
): typeof pantryIngredients.$inferInsert => ({
  householdId: dest.householdId,
  userId: source.userId,
  ingredientId: dest.ingredientId,
  ingredientAliasId: dest.ingredientAliasId ?? null,
  ...entryFieldsColumns(fields),
});

/** Group incoming rows by destination, fold into existing target rows, and move or copy survivors. */
async function foldPantryGroupsTx(
  tx: DbTransaction,
  incomingRows: readonly PantryMoveRow[],
  destination: (row: PantryMoveRow) => PantryDestination,
  mode: "move" | "copy"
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
    const targetRows = await readPantryMoveRowsTx(
      tx,
      and(
        eq(pantryIngredients.householdId, destHouseholdId),
        eq(pantryIngredients.ingredientId, destIngredientId),
        mode === "move" ? notInArray(pantryIngredients.id, incomingIds) : undefined
      )
    );

    const plan = foldPantryEntries(targetRows.map(toFoldEntry), rows.map(toFoldEntry));
    const toDelete =
      mode === "move" ? [...plan.deleteTargetIds, ...plan.deleteIncomingIds] : plan.deleteTargetIds;

    if (toDelete.length > 0) {
      await tx.delete(pantryIngredients).where(inArray(pantryIngredients.id, toDelete));
    }

    const incomingUpdated = plan.updated.filter((update) => update.source === "incoming");

    for (const update of plan.updated) {
      if (update.source !== "target") continue;
      await tx
        .update(pantryIngredients)
        .set(entryUpdateSet(update.fields))
        .where(eq(pantryIngredients.id, update.id));
    }

    if (mode === "move") {
      for (const update of incomingUpdated) {
        const dest = destination(rowById.get(update.id)!);

        await tx
          .update(pantryIngredients)
          .set({ ...destinationColumns(dest), ...entryUpdateSet(update.fields) })
          .where(eq(pantryIngredients.id, update.id));
      }

      for (const entry of plan.distinctIncoming) {
        const dest = destination(rowById.get(entry.id)!);

        await tx
          .update(pantryIngredients)
          .set({ ...destinationColumns(dest), ...entryFieldsColumns(entry.fields) })
          .where(eq(pantryIngredients.id, entry.id));
      }
      continue;
    }

    const toInsert = [...incomingUpdated, ...plan.distinctIncoming].map((entry) => {
      const source = rowById.get(entry.id)!;

      return copiedEntryInsertRow(source, destination(source), entry.fields);
    });

    if (toInsert.length > 0) {
      await tx.insert(pantryIngredients).values(toInsert);
    }
  }
}

/** Move Pantry rows to their destination, folding into existing entries (ADR-0036). */
export async function movePantryRowsTx(
  tx: DbTransaction,
  incomingRows: readonly PantryMoveRow[],
  destination: (row: PantryMoveRow) => PantryDestination
): Promise<void> {
  await foldPantryGroupsTx(tx, incomingRows, destination, "move");
}

/** Read rows matching `where` and move them by `destination`, folding at the destination. */
export async function movePantryRowsByConditionTx(
  tx: DbTransaction,
  where: SQL | undefined,
  destination: (row: PantryMoveRow) => PantryDestination
): Promise<void> {
  const rows = await readPantryMoveRowsTx(tx, where);

  await movePantryRowsTx(tx, rows, destination);
}

/** Copy Pantry rows from a split food into one target food, folding per household (ADR-0036). */
export async function copyPantryRowsIntoFoodTx(
  tx: DbTransaction,
  sourceRows: readonly PantryMoveRow[],
  target: { ingredientId: string; ingredientAliasId: string | null }
): Promise<void> {
  await foldPantryGroupsTx(
    tx,
    sourceRows,
    (row) => ({
      householdId: row.householdId,
      ingredientId: target.ingredientId,
      ingredientAliasId: target.ingredientAliasId,
    }),
    "copy"
  );
}

/** One of the household's Pantry Ingredients with its name. */
async function findPantryIngredient(
  id: string,
  householdId: string,
  tx: Db = db
): Promise<PantryIngredientDto | null> {
  return findOnePantryIngredient(householdRow(pantryIngredients, householdId, id), tx);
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
  const covered = coveredCte(householdId, "kept");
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
