import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import z from "zod";

import type { Db } from "@norish/db/drizzle";
import type { GroceryDto, GroceryInsertDto } from "@norish/shared/contracts/dto/groceries";
import type { RecurrenceRule } from "@norish/shared/contracts/recurrence";
import { db } from "@norish/db/drizzle";
import { dbLogger } from "@norish/db/logger";
import { groceries, recurringGroceries } from "@norish/db/schema";
import {
  GrocerySelectBaseSchema,
  GroceryUpdateBaseSchema,
  RecurringGroceryInsertBaseSchema,
  RecurringGrocerySelectBaseSchema,
  RecurringGroceryUpdateBaseSchema,
} from "@norish/shared/contracts/zod";
import { getTodayString, shouldBeActive } from "@norish/shared/lib/recurrence/calculator";

import type { CreatedGroceries } from "./groceries";
import type { FollowedGroceries } from "./meal-groceries";
import type { MutationOutcome } from "./mutation-outcomes";
import { createGroceries } from "./groceries";
import { lockGroceryList } from "./grocery-list-lock";
import { assertOwnReferences, householdRow, ownRowIds } from "./household-rows";
import { followUnticked } from "./meal-groceries";
import {
  holdMealsOn,
  settleBoughtShares,
  settleEditedLine,
  settleRemovedLines,
} from "./meal-shares";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";

export type RecurringGroceryDto = z.output<typeof RecurringGrocerySelectBaseSchema>;
export type RecurringGroceryInsertDto = z.input<typeof RecurringGroceryInsertBaseSchema>;
export type RecurringGroceryUpdateDto = z.input<typeof RecurringGroceryUpdateBaseSchema>;

/** Thrown inside a transaction to roll back a version-guarded write that matched zero rows. */
class StaleWriteError extends Error {}

export async function getRecurringGroceryById(
  id: string,
  householdId: string
): Promise<RecurringGroceryDto | null> {
  const [row] = await db
    .select()
    .from(recurringGroceries)
    .where(householdRow(recurringGroceries, householdId, id))
    .limit(1);

  if (!row) return null;

  const parsed = RecurringGrocerySelectBaseSchema.safeParse(row);

  if (!parsed.success) throw new Error("Failed to parse recurring grocery by id");

  return parsed.data;
}

export async function listRecurringGroceriesByHousehold(
  householdId: string
): Promise<RecurringGroceryDto[]> {
  const rows = await db
    .select()
    .from(recurringGroceries)
    .where(eq(recurringGroceries.householdId, householdId))
    .orderBy(desc(recurringGroceries.createdAt));

  const parsed = z.array(RecurringGrocerySelectBaseSchema).safeParse(rows);

  if (!parsed.success) throw new Error("Failed to parse recurring groceries");

  return parsed.data;
}

/** Recurring groceries made, each with the grocery it put on the list (`CreatedGroceries`). */
export interface CreatedRecurringGroceries extends Pick<CreatedGroceries, "shifted"> {
  created: Array<{ recurringGrocery: RecurringGroceryDto; grocery: GroceryDto }>;
}

/** The foods and spellings rows name, for `assertOwnReferences`. */
function foodsOf(
  rows: ReadonlyArray<{ ingredientId?: string | null; ingredientAliasId?: string | null }>
) {
  return {
    ingredientIds: rows.map((row) => row.ingredientId),
    ingredientAliasIds: rows.map((row) => row.ingredientAliasId),
  };
}

/** Create recurring groceries and the grocery each puts on the list, all or none. */
export async function createRecurringGroceries(
  items: Array<{
    recurring: RecurringGroceryInsertDto;
    grocery: { id: string; groceries: GroceryInsertDto };
  }>,
  householdId: string,
  tx: Db = db
): Promise<CreatedRecurringGroceries> {
  return await tx.transaction(async (trx) => {
    if (items.some(({ recurring }) => recurring.householdId !== householdId)) {
      throw new Error("Recurring groceries are created in the household they are listed for");
    }
    await lockGroceryList(trx, householdId);
    await assertOwnReferences(householdId, foodsOf(items.map(({ recurring }) => recurring)), trx);
    const rows = await trx
      .insert(recurringGroceries)
      .values(
        items.map(({ recurring }) => ({
          ...recurring,
          amount: recurring.amount != null ? String(recurring.amount) : null,
        }))
      )
      .returning();
    const parsed = z.array(RecurringGrocerySelectBaseSchema).safeParse(rows);

    if (!parsed.success) throw new Error("Failed to parse created recurring groceries");

    const made = await createGroceries(
      items.map(({ grocery }) => grocery),
      householdId,
      trx
    );
    const groceryOf = new Map(made.created.map((grocery) => [grocery.recurringGroceryId, grocery]));

    return {
      created: parsed.data.map((recurringGrocery) => {
        const grocery = groceryOf.get(recurringGrocery.id);

        if (!grocery) throw new Error("Failed to create a recurring grocery's grocery");

        return { recurringGrocery, grocery };
      }),
      shifted: made.shifted,
    };
  });
}

export async function updateRecurringGrocery(
  data: RecurringGroceryUpdateDto,
  householdId: string
): Promise<RecurringGroceryDto | null> {
  const updateData = {
    ...data,
    amount: data.amount != null ? String(data.amount) : undefined,
    updatedAt: new Date(),
  };

  await assertOwnReferences(householdId, foodsOf([data]));
  const [row] = await db
    .update(recurringGroceries)
    .set({ ...updateData, version: sql`${recurringGroceries.version} + 1` })
    .where(householdRow(recurringGroceries, householdId, data.id, data.version))
    .returning();

  if (!row) return null;

  const parsed = RecurringGrocerySelectBaseSchema.safeParse(row);

  if (!parsed.success) throw new Error("Failed to parse updated recurring grocery");

  return parsed.data;
}

export async function updateRecurringGroceryWithGrocery(
  householdId: string,
  recurringData: RecurringGroceryUpdateDto,
  groceryRef: {
    id: string;
    version: number;
    storeId?: string | null;
    purchaseAmount?: number | null;
  },
  tx: Db = db
): Promise<MutationOutcome<{ recurringGrocery: RecurringGroceryDto; grocery: GroceryDto }>> {
  const updateData = {
    ...recurringData,
    amount: recurringData.amount != null ? String(recurringData.amount) : undefined,
    updatedAt: new Date(),
  };

  try {
    const result = await tx.transaction(async (trx) => {
      await assertOwnReferences(
        householdId,
        { storeIds: [groceryRef.storeId], ...foodsOf([recurringData]) },
        trx
      );
      const [recurringRow] = await trx
        .update(recurringGroceries)
        .set({ ...updateData, version: sql`${recurringGroceries.version} + 1` })
        .where(
          householdRow(recurringGroceries, householdId, recurringData.id, recurringData.version)
        )
        .returning();

      if (!recurringRow) throw new StaleWriteError();

      const recurringParsed = RecurringGrocerySelectBaseSchema.safeParse(recurringRow);

      if (!recurringParsed.success) throw new Error("Failed to parse updated recurring grocery");

      const groceryUpdate = GroceryUpdateBaseSchema.safeParse({
        id: groceryRef.id,
        version: groceryRef.version,
        name: recurringParsed.data.name,
        // The grocery names what its recurring grocery names, and so the same food.
        ingredientAliasId: recurringRow.ingredientAliasId,
        ingredientId: recurringRow.ingredientId,
        unit: recurringParsed.data.unit || null,
        amount: recurringParsed.data.amount,
        purchaseAmount: groceryRef.purchaseAmount,
        ...(groceryRef.storeId !== undefined ? { storeId: groceryRef.storeId } : {}),
      });

      if (!groceryUpdate.success) throw new Error("Invalid grocery update for recurring grocery");

      const [groceryRow] = await trx
        .update(groceries)
        .set({ ...(groceryUpdate.data as any), version: sql`${groceries.version} + 1` })
        .where(householdRow(groceries, householdId, groceryRef.id, groceryRef.version))
        .returning();

      if (!groceryRow) throw new StaleWriteError();

      const groceryParsed = GrocerySelectBaseSchema.safeParse(groceryRow);

      if (!groceryParsed.success) throw new Error("Failed to parse updated grocery");
      await settleEditedLine(trx, householdId, groceryParsed.data);

      return { recurringGrocery: recurringParsed.data, grocery: groceryParsed.data };
    });

    return appliedOutcome(result);
  } catch (err) {
    if (err instanceof StaleWriteError) return staleOutcome();
    throw err;
  }
}

export async function detachRecurringGrocery(
  householdId: string,
  input: {
    recurringGroceryId: string;
    recurringVersion: number;
    grocery: {
      id: string;
      version: number;
      name: string | null;
      ingredientAliasId?: string | null;
      ingredientId?: string | null;
      unit: string | null;
      amount: number | null;
      storeId?: string | null;
      purchaseAmount?: number | null;
    };
  },
  tx: Db = db
): Promise<MutationOutcome<GroceryDto>> {
  const groceryUpdate = GroceryUpdateBaseSchema.safeParse(input.grocery);

  if (!groceryUpdate.success) throw new Error("Invalid grocery update for detach");

  try {
    const grocery = await tx.transaction(async (trx) => {
      await assertOwnReferences(
        householdId,
        { storeIds: [input.grocery.storeId], ...foodsOf([input.grocery]) },
        trx
      );
      const deleted = await trx
        .delete(recurringGroceries)
        .where(
          householdRow(
            recurringGroceries,
            householdId,
            input.recurringGroceryId,
            input.recurringVersion
          )
        )
        .returning({ id: recurringGroceries.id });

      if (!deleted[0]) throw new StaleWriteError();

      // The FK ON DELETE SET NULL detaches the grocery without bumping its
      // version, so the guard below still matches the client-supplied version.
      const [row] = await trx
        .update(groceries)
        .set({ ...(groceryUpdate.data as any), version: sql`${groceries.version} + 1` })
        .where(householdRow(groceries, householdId, input.grocery.id, input.grocery.version))
        .returning();

      if (!row) throw new StaleWriteError();

      const validated = GrocerySelectBaseSchema.safeParse(row);

      if (!validated.success) throw new Error("Failed to parse detached grocery");
      await settleEditedLine(trx, householdId, validated.data);

      return validated.data;
    });

    return appliedOutcome(grocery);
  } catch (err) {
    if (err instanceof StaleWriteError) return staleOutcome();
    throw err;
  }
}

export async function checkRecurringGrocery(input: {
  householdId: string;
  groceryId: string;
  groceryVersion: number;
  isDone: boolean;
  recurringUpdate: {
    id: string;
    version: number;
    lastCheckedDate: string;
    nextPlannedFor: string;
  } | null;
}): Promise<
  MutationOutcome<{
    grocery: GroceryDto;
    recurringGrocery: RecurringGroceryDto | null;
    /** What an untick did to the groceries of the meals on the line. */
    followed: FollowedGroceries[];
  }>
> {
  try {
    const result = await db.transaction(async (trx) => {
      // A line done between an add's read of the list and its write would be merged into.
      await lockGroceryList(trx, input.householdId);
      const meals = input.isDone
        ? null
        : await holdMealsOn(trx, input.householdId, [input.groceryId]);

      const [groceryRow] = await trx
        .update(groceries)
        .set({ isDone: input.isDone, version: sql`${groceries.version} + 1` })
        .where(householdRow(groceries, input.householdId, input.groceryId, input.groceryVersion))
        .returning();

      if (!groceryRow) throw new StaleWriteError();

      const groceryParsed = GrocerySelectBaseSchema.safeParse(groceryRow);

      if (!groceryParsed.success) throw new Error("Failed to parse checked grocery");

      let recurringGrocery: RecurringGroceryDto | null = null;

      if (input.recurringUpdate) {
        const [recurringRow] = await trx
          .update(recurringGroceries)
          .set({
            lastCheckedDate: input.recurringUpdate.lastCheckedDate,
            nextPlannedFor: input.recurringUpdate.nextPlannedFor,
            updatedAt: new Date(),
            version: sql`${recurringGroceries.version} + 1`,
          })
          .where(
            householdRow(
              recurringGroceries,
              input.householdId,
              input.recurringUpdate.id,
              input.recurringUpdate.version
            )
          )
          .returning();

        if (!recurringRow) throw new StaleWriteError();

        const recurringParsed = RecurringGrocerySelectBaseSchema.safeParse(recurringRow);

        if (!recurringParsed.success) throw new Error("Failed to parse checked recurring grocery");

        recurringGrocery = recurringParsed.data;
      }

      const followed = meals ? await followUnticked(trx, input.householdId, meals) : [];

      return { grocery: groceryParsed.data, recurringGrocery, followed };
    });

    return appliedOutcome(result);
  } catch (err) {
    if (err instanceof StaleWriteError) return staleOutcome();
    throw err;
  }
}

export async function deleteRecurringGroceryById(
  householdId: string,
  id: string,
  version?: number
): Promise<{ stale: boolean; deletedGroceryIds: string[] }> {
  return await db.transaction(async (trx) => {
    // Its lines go too, so it waits for an add planning a merge into one.
    await lockGroceryList(trx, householdId);

    // Capture linked grocery ids before the delete: the FK ON DELETE SET NULL
    // would clear recurringGroceryId, making them unfindable afterwards.
    const linked = await trx
      .select({ id: groceries.id })
      .from(groceries)
      .where(and(eq(groceries.recurringGroceryId, id), eq(groceries.householdId, householdId)));

    const deletedRows = await trx
      .delete(recurringGroceries)
      .where(householdRow(recurringGroceries, householdId, id, version))
      .returning({ id: recurringGroceries.id });

    if (deletedRows.length === 0) {
      return { stale: Boolean(version), deletedGroceryIds: [] };
    }

    const linkedIds = linked.map((g) => g.id);

    if (linkedIds.length > 0) {
      const removed = await trx
        .delete(groceries)
        .where(and(inArray(groceries.id, linkedIds), eq(groceries.householdId, householdId)))
        .returning({ id: groceries.id, isDone: groceries.isDone });

      await settleRemovedLines(trx, householdId, removed);
    }

    return { stale: false, deletedGroceryIds: linkedIds };
  });
}

export async function deleteRecurringGroceryByIds(
  ids: string[],
  householdId: string
): Promise<void> {
  if (ids.length === 0) return;
  await db
    .delete(recurringGroceries)
    .where(
      and(inArray(recurringGroceries.id, ids), eq(recurringGroceries.householdId, householdId))
    );
}

export type DueRecurringGrocery = {
  recurringGrocery: {
    id: string;
    version: number;
    householdId: string;
    name: string;
    unit: string | null;
    amount: number | null;
    nextPlannedFor: string;
    lastCheckedDate: string | null;
    recurrenceRule: RecurrenceRule;
    recurrenceInterval: number;
    recurrenceWeekday: number | null;
  };
  grocery: {
    id: string;
    version: number;
    name: string | null;
    unit: string | null;
    isDone: boolean;
    amount: number | null;
    recipeIngredientId: string | null;
    recurringGroceryId: string | null;
    storeId: string | null;
    sortOrder: number;
  };
};

export async function getDueRecurringGroceries(): Promise<DueRecurringGrocery[]> {
  const today = getTodayString();

  // Find all recurring groceries that are due (nextPlannedFor <= today)
  const dueRecurringRows = await db
    .select()
    .from(recurringGroceries)
    .where(lte(recurringGroceries.nextPlannedFor, today));

  if (dueRecurringRows.length === 0) {
    return [];
  }

  const results: DueRecurringGrocery[] = [];

  // Process each due recurring item
  for (const recurringRow of dueRecurringRows) {
    const isActive = shouldBeActive(recurringRow.nextPlannedFor, recurringRow.lastCheckedDate);

    if (!isActive) {
      continue;
    }

    // Find the associated grocery item
    const [groceryRow] = await db
      .select()
      .from(groceries)
      .where(
        and(
          eq(groceries.recurringGroceryId, recurringRow.id),
          eq(groceries.householdId, recurringRow.householdId)
        )
      )
      .limit(1);

    if (!groceryRow) {
      dbLogger.warn({ recurringGroceryId: recurringRow.id }, "No grocery found for recurring item");
      continue;
    }

    // Only include if the grocery is marked as done (needs unchecking)
    if (groceryRow.isDone) {
      // Parse grocery through Zod schema to ensure correct types (amount as number)
      const groceryParsed = GrocerySelectBaseSchema.safeParse(groceryRow);

      if (!groceryParsed.success) {
        dbLogger.warn({ groceryId: groceryRow.id }, "Failed to parse grocery");
        continue;
      }

      // Parse recurring grocery for correct amount type
      const recurringParsed = RecurringGrocerySelectBaseSchema.safeParse(recurringRow);

      if (!recurringParsed.success) {
        dbLogger.warn({ recurringGroceryId: recurringRow.id }, "Failed to parse recurring grocery");
        continue;
      }

      results.push({
        recurringGrocery: { ...recurringParsed.data, householdId: recurringRow.householdId },
        grocery: {
          ...groceryParsed.data,
          version: groceryParsed.data.version,
        },
      });
    }
  }

  return results;
}

/** Opens the household's ticked grocery for its next occurrence: what was bought stays its meals',
 * and the line, now the member's own, follows none. */
export async function uncheckGrocery(groceryId: string, householdId: string): Promise<void> {
  await db.transaction(async (trx) => {
    await lockGroceryList(trx, householdId);
    const opened = await trx
      .update(groceries)
      .set({ isDone: false, version: sql`${groceries.version} + 1` })
      .where(and(householdRow(groceries, householdId, groceryId), eq(groceries.isDone, true)))
      .returning({ id: groceries.id });

    if (opened.length > 0) await settleBoughtShares(trx, householdId, groceryId);
  });
}

/** The household a recurring grocery belongs to, for the household guard. */
/** Whether the household's recurring grocery exists; another household's is refused. */
export async function ownRecurringGroceryExists(
  householdId: string,
  recurringGroceryId: string
): Promise<boolean> {
  return (await ownRowIds(recurringGroceries, householdId, [recurringGroceryId])).size > 0;
}
