import { randomUUID } from "node:crypto";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { and, eq, inArray, lt, notExists } from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";
import z from "zod";

import type { DbTransaction } from "@norish/db/drizzle";
import type { IngredientRef } from "@norish/db/repositories/ingredient-aliases";
import type { MeasurementSystem } from "@norish/shared/contracts/dto/recipe";
import type {
  RecipeIngredientInsertDto,
  RecipeIngredientsDto,
} from "@norish/shared/contracts/dto/recipe-ingredient";
import type { LineJoin } from "@norish/shared/lib/line-foods";
import { dbLogger } from "@norish/db/logger";
import { getUnits } from "@norish/db/repositories/units";
import { recipeIngredientFoods, recipeIngredients, recipes } from "@norish/db/schema";
import {
  RecipeIngredientInputSchema,
  RecipeIngredientSelectWithNameSchema,
  RecipeIngredientsInsertBaseSchema,
} from "@norish/shared/contracts/zod/recipe-ingredients";
import { groupBy } from "@norish/shared/lib/group-by";
import { rangeTop, storedUnit } from "@norish/shared/lib/ingredient-line";
import { lineNamesNoFood } from "@norish/shared/lib/ingredient-text";

import { isAnyOf } from "./array-params";
import { StaleLineHouseholdError } from "./constraint-violation";
import {
  assertOwnReferences,
  ForeignHouseholdReferenceError,
  lockRecipeHouseholdsTx,
} from "./household-rows";

/** The foods a line's text resolved to, in order, and how several go together. */
export interface LineResolution {
  foods: readonly IngredientRef[];
  joined: LineJoin | null;
}

/**
 * The resolver's answer for every line text of a recipe write, which mints nothing itself: the
 * foods each text names, or null for none.
 */
export type IngredientResolutions = ReadonlyMap<string, LineResolution | null>;

/**
 * A recipe line's text, its foods' aliases in order and their join; null for a line with no
 * text, and no foods for one that names none (a heading, a colon line with no amount).
 */
export function resolvedRecipeLineValues(
  { ingredientName, amount }: { ingredientName?: string; amount?: unknown },
  resolutions: IngredientResolutions
): { name: string; joined: LineJoin | null; aliasIds: string[] } | null {
  if (!ingredientName) return null;
  if (lineNamesNoFood({ text: ingredientName, amount })) {
    return { name: ingredientName, joined: null, aliasIds: [] };
  }

  const resolved = resolutions.get(ingredientName);

  if (resolved === undefined)
    throw new Error(`Ingredient text was not resolved: ${ingredientName}`);

  return {
    name: ingredientName,
    joined: resolved?.joined ?? null,
    aliasIds: resolved?.foods.map((food) => food.aliasId) ?? [],
  };
}

const earlierFood = alias(recipeIngredientFoods, "earlier");

/** Keeps each line's first food of `foods`, the line foods table or an alias of it. */
export function isFirstLineFood(
  foods: { recipeIngredientId: AnyPgColumn; position: AnyPgColumn } = recipeIngredientFoods
): SQL {
  return notExists(
    new QueryBuilder()
      .select({ position: earlierFood.position })
      .from(earlierFood)
      .where(
        and(
          eq(earlierFood.recipeIngredientId, foods.recipeIngredientId),
          lt(earlierFood.position, foods.position)
        )
      )
  );
}

/** A recipe line and the aliases of its foods, in order. */
export interface LineFoods {
  id: string;
  aliasIds: readonly string[];
}

/**
 * Write each line's foods in order, over the ones it had. A line resolved in a catalogue its recipe
 * has left since (a leave or join committed first) is refused, to be resolved again.
 */
export async function writeRecipeLineFoodsTx(
  tx: DbTransaction,
  lines: readonly LineFoods[]
): Promise<void> {
  if (lines.length === 0) return;
  await assertLinesFitRecipesTx(tx, lines);

  await tx.delete(recipeIngredientFoods).where(
    inArray(
      recipeIngredientFoods.recipeIngredientId,
      lines.map((line) => line.id)
    )
  );

  const rows = lines.flatMap(({ id, aliasIds }) =>
    aliasIds.map((ingredientAliasId, position) => ({
      recipeIngredientId: id,
      position,
      ingredientAliasId,
    }))
  );

  if (rows.length > 0) await tx.insert(recipeIngredientFoods).values(rows);
}

/** A stored line's amount, upper amount and unit, as read for an update. */
export interface StoredLineAmount {
  id: string;
  amount: string | null;
  amountMax: string | null;
  unit: string | null;
}

/** The upper amount to store: the one sent, or, from a client older than ranges that leaves it
 * out, the stored one while the line's amount and unit stay as stored. Only above `amount`. */
export function amountMaxToStore(
  amount: number | null,
  unit: string | null,
  sent: unknown,
  stored: StoredLineAmount | undefined
): number | null {
  const kept =
    sent !== undefined
      ? sent == null
        ? null
        : Number(sent)
      : stored?.amountMax != null && Number(stored.amount) === amount && stored.unit === unit
        ? Number(stored.amountMax)
        : null;

  return rangeTop(amount, kept);
}

/** A recipe line to insert, and the aliases of its foods, in order. */
export interface NewRecipeLine {
  row: z.output<typeof RecipeIngredientsInsertBaseSchema>;
  aliasIds: readonly string[];
}

/** Every line's spellings are its recipe's household's or the seed's, read in the write's transaction. */
async function assertLinesFitRecipesTx(tx: DbTransaction, lines: readonly LineFoods[]) {
  const named = lines.filter((line) => line.aliasIds.length > 0);

  if (named.length === 0) return;
  const recipeHousehold = new Map(
    (
      await tx
        .select({ id: recipeIngredients.id, householdId: recipes.householdId })
        .from(recipeIngredients)
        .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
        .where(
          isAnyOf(
            recipeIngredients.id,
            named.map((line) => line.id),
            "uuid"
          )
        )
    ).map((row) => [row.id, row.householdId])
  );
  const byHousehold = groupBy(named, (line) => recipeHousehold.get(line.id) ?? "");

  for (const [householdId, held] of byHousehold) {
    if (!householdId) continue;
    try {
      await assertOwnReferences(
        householdId,
        { ingredientAliasIds: held.flatMap((line) => line.aliasIds) },
        tx
      );
    } catch (error) {
      throw error instanceof ForeignHouseholdReferenceError ? new StaleLineHouseholdError() : error;
    }
  }
}

/**
 * Insert recipe lines with their foods, answering the rows inserted. Ids are made here, so each
 * line's foods are written against its own row.
 */
export async function insertRecipeLinesTx(
  tx: DbTransaction,
  lines: readonly NewRecipeLine[]
): Promise<Array<typeof recipeIngredients.$inferSelect>> {
  if (lines.length === 0) return [];

  const made = lines.map((line) => ({ ...line, id: randomUUID() }));
  const inserted = await tx
    .insert(recipeIngredients)
    .values(
      made.map(({ row, id }) => ({
        ...row,
        id,
        amount: row.amount?.toString() ?? null,
        amountMax: row.amountMax?.toString() ?? null,
        order: row.order.toString(),
      }))
    )
    .onConflictDoNothing()
    .returning();
  const insertedIds = new Set(inserted.map((row) => row.id));

  await writeRecipeLineFoodsTx(
    tx,
    made.filter((line) => insertedIds.has(line.id))
  );

  return inserted;
}

export async function attachIngredientsToRecipeByInputTx(
  tx: any,
  payloadIngredients: RecipeIngredientInsertDto[],
  resolutions: IngredientResolutions
): Promise<RecipeIngredientsDto[]> {
  if (!payloadIngredients?.length) return [];

  const parsedInput = z.array(RecipeIngredientInputSchema).safeParse(payloadIngredients);

  if (!parsedInput.success) {
    dbLogger.error({ err: parsedInput.error }, "Invalid RecipeIngredientsDto");
    throw new Error("Invalid RecipeIngredientsDto");
  }
  const items = parsedInput.data;

  await lockRecipeHouseholdsTx(tx, {
    recipeIds: [...new Set(items.flatMap((ri) => (ri.recipeId ? [ri.recipeId] : [])))],
  });

  const units = await getUnits();

  const lines = items.flatMap((ri) => {
    const line = resolvedRecipeLineValues(ri, resolutions);

    if (!line) return [];

    return [
      {
        row: {
          recipeId: ri.recipeId,
          name: line.name,
          joined: line.joined,
          amount: ri.amount != null ? Number(ri.amount) : null,
          amountMax: rangeTop(ri.amount, ri.amountMax),
          unit: storedUnit(ri.unit, units),
          order: ri.order,
          systemUsed: (ri.systemUsed as MeasurementSystem) || "metric",
        },
        aliasIds: line.aliasIds,
      },
    ];
  });

  if (!lines.length) return [];

  const rowsSchema = z.array(RecipeIngredientsInsertBaseSchema);
  const validatedRows = rowsSchema.safeParse(lines.map((line) => line.row));

  if (!validatedRows.success) {
    dbLogger.error({ err: validatedRows.error }, "Invalid recipeIngredients insert payload");
    throw new Error("Invalid recipeIngredients insert payload");
  }

  const inserted = await insertRecipeLinesTx(
    tx,
    validatedRows.data.map((row, index) => ({ row, aliasIds: lines[index]!.aliasIds }))
  );

  if (!inserted.length) return [];

  const insertedWithNames = inserted.map((ri: any) => ({
    ...ri,
    ingredientId: resolutions.get(ri.name)?.foods[0]?.ingredientId ?? null,
    amount: ri.amount != null ? Number(ri.amount) : null,
    amountMax: ri.amountMax != null ? Number(ri.amountMax) : null,
    ingredientName: ri.name,
    order: ri.order,
  }));

  const parsedInserted = z.array(RecipeIngredientSelectWithNameSchema).safeParse(insertedWithNames);

  if (!parsedInserted.success) {
    dbLogger.error({ err: parsedInserted.error }, "Failed to parse inserted ingredients");
    throw new Error("Failed to parse inserted ingredients");
  }

  return parsedInserted.data;
}
