import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { CreatedGroceries } from "@norish/db";
import type { DbTransaction } from "@norish/db/drizzle";
import type { IngredientRef } from "@norish/db/repositories/ingredient-aliases";
import type { FollowedGroceries, MealFoods } from "@norish/db/repositories/meal-groceries";
import type { IngredientStoreFinder } from "@norish/db/repositories/stores";
import type {
  GroceryIngredientColumns,
  GroceryName,
} from "@norish/shared-server/ingredients/groceries";
import type { GroceryDto, GroceryUpdateDto } from "@norish/shared/contracts";
import {
  assignGroceryToStore,
  createGroceries,
  deleteGroceryByIds,
  getGroceriesByIds,
  getRecipeInfoForGroceries,
  GroceryCreateSchema,
  GroceryDeleteSchema,
  GroceryToggleSchema,
  GroceryUpdateBaseSchema,
  holdMeals,
  landMealAdds,
  listGroceriesByHousehold,
  listGroceryNames,
  listMealShareNames,
  lockPlanAndGroceries,
  ownGroceryIds,
  untickGroceries,
  updateGroceries,
  withoutAddedElsewhere,
} from "@norish/db";
import { withTransaction } from "@norish/db/drizzle";
import {
  listRecurringGroceriesByHousehold,
  ownRecurringGroceryExists,
} from "@norish/db/repositories/recurring-groceries";
import {
  ingredientStoreFinder,
  upsertIngredientStorePreference,
} from "@norish/db/repositories/stores";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import {
  groceryParts,
  ingredientColumns,
  resolveGroceryNames,
} from "@norish/shared-server/ingredients/groceries";
import { writeResolved } from "@norish/shared-server/ingredients/resolver";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { groceries } from "@norish/shared-server/realtime/groceries";
import {
  AssignGroceryToStoreInputSchema,
  SpokenGroceriesSchema,
} from "@norish/shared/contracts/zod";
import { normalizeUnitForGrouping } from "@norish/shared/lib/grocery-grouping";
import { mergeGroceryNames, mergeKey, usualNames } from "@norish/shared/lib/grocery-names";
import { parseEditedGroceryLine, storedUnit } from "@norish/shared/lib/ingredient-line";

import { afterCommit } from "../../after-commit";
import { noticeGroceries } from "../stores/pricing";
import { assertStoreAccess } from "../stores/stores-helpers";

export type GroceryProcedureContext = {
  user: { id: string };
  householdId: string;
};

/**
 * Remember the Store a member sent a grocery's Ingredient to, so the household's next
 * line of that food goes there too. A line with no Ingredient yet (added
 * offline, or nameless), or sent to no Store, teaches nothing.
 */
export async function rememberStorePreference(
  householdId: string,
  userId: string,
  ingredientId: string | null | undefined,
  storeId: string | null | undefined
): Promise<void> {
  if (!ingredientId || !storeId) return;
  await upsertIngredientStorePreference(householdId, userId, ingredientId, storeId);
  log.debug({ userId, ingredientId, storeId }, "Saved ingredient store preference");
}

/** The ids among these that still exist, once every one is the household's own. */
export async function groceriesOfHousehold(
  ctx: Pick<GroceryProcedureContext, "householdId">,
  groceryIds: string[]
): Promise<Set<string>> {
  return ownGroceryIds(ctx.householdId, groceryIds);
}

/** A grocery's edited text, read against its stored line; a text that reads as nothing is refused. */
export async function parseEditedGrocery(
  ctx: Pick<GroceryProcedureContext, "householdId">,
  groceryId: string,
  raw: string
) {
  const units = await getUnits();
  const [stored] = await getGroceriesByIds([groceryId], ctx.householdId);
  const parsed = parseEditedGroceryLine(raw, stored, units);

  if (!parsed) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid grocery data" });

  return parsed;
}

/** A recurring grocery a procedure names is the household's own. */
export async function assertRecurringAccess(
  ctx: Pick<GroceryProcedureContext, "householdId">,
  recurringGroceryId: string
): Promise<void> {
  if (!(await ownRecurringGroceryExists(ctx.householdId, recurringGroceryId))) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Recurring grocery not found" });
  }
}

type GroceryMergeCandidate = {
  id: string;
  name: string | null;
  unit: string | null;
  amount: number | null;
  purchaseAmount?: number | null;
  isDone: boolean;
  recipeIngredientId: string | null;
  recurringGroceryId: string | null;
  storeId: string | null;
  sortOrder: number;
};

/**
 * The grocery a rename or detach edits, written first in the transaction that adds its name's other
 * foods, under its name's food. `write` answers null where the edit is stale; nothing is written.
 */
export interface GroceryEdit {
  name: GroceryName;
  /** The edited line's own recipe line: kept, so not checked again, even out of view. */
  keptRecipeLine?: string | null;
  write: (ingredient: GroceryIngredientColumns, tx: DbTransaction) => Promise<GroceryDto | null>;
}

/** A split name's other foods, added as typed groceries with the edited line's amount and unit. */
export function otherFoods(
  others: ReadonlyArray<{ name: string }>,
  line: { amount: number | null; unit: string | null },
  recipeIngredientId: string | null = null
): Array<z.infer<typeof GroceryCreateSchema>> {
  return others.map(({ name }) => ({
    name,
    amount: line.amount,
    unit: line.unit,
    isDone: false,
    recipeIngredientId,
  }));
}

/** The household's grocery names, listed and archived, most used first. */
export async function listGroceryNamesData(ctx: GroceryProcedureContext) {
  log.debug({ userId: ctx.user.id }, "Listing grocery names");

  return mergeGroceryNames(await listGroceryNames(ctx.householdId));
}

/** The names the household writes often, best first; the reader leaves out what is on the list. */
export async function listUsualsData(ctx: GroceryProcedureContext) {
  return usualNames(await listGroceryNames(ctx.householdId, { byHandOnly: true }));
}

export async function listGroceriesData(ctx: GroceryProcedureContext) {
  log.debug({ userId: ctx.user.id }, "Listing groceries");

  const [groceries, recurringGroceries] = await Promise.all([
    listGroceriesByHousehold(ctx.householdId),
    listRecurringGroceriesByHousehold(ctx.householdId),
  ]);

  const recipeIngredientIds = groceries
    .map((grocery) => grocery.recipeIngredientId)
    .filter((id): id is string => id !== null);

  const recipeInfoMap = await getRecipeInfoForGroceries(recipeIngredientIds, ctx.householdId);
  const recipeMap: Record<string, { recipeId: string; recipeName: string }> = {};

  // A line of a recipe only shared with the household names none.
  for (const [key, { recipeId, recipeName, usable }] of recipeInfoMap) {
    if (usable) recipeMap[key] = { recipeId, recipeName };
  }

  log.debug(
    {
      userId: ctx.user.id,
      groceryCount: groceries.length,
      recurringCount: recurringGroceries.length,
      recipeMapSize: Object.keys(recipeMap).length,
    },
    "Groceries listed"
  );

  return { groceries, recurringGroceries, recipeMap };
}

/**
 * Which adds merge into the open lines, read in `tx` under the list lock so no removal or toggle
 * lands between the read and the write, and which are new lines under their resolved names.
 */
async function planAdds(
  ctx: GroceryProcedureContext,
  parts: Array<z.infer<typeof GroceryCreateSchema>>,
  aliases: Array<IngredientRef | null>,
  edit: GroceryEdit | undefined,
  units: UnitsMap,
  findStore: IngredientStoreFinder,
  tx?: DbTransaction
) {
  // An edit with no other foods has nothing to merge into.
  const existingGroceries =
    parts.length > 0
      ? await listGroceriesByHousehold(ctx.householdId, { includeDone: false }, tx)
      : [];
  const existingByKey = new Map<string, GroceryMergeCandidate>();

  for (const grocery of existingGroceries) {
    const normalizedName = mergeKey(grocery.name);

    // The grocery an edit renames is not merged into under the name it is losing.
    if (normalizedName && grocery.id !== edit?.name.groceryId) {
      const recipeKey = grocery.recipeIngredientId ?? "manual";
      const recurringKey = grocery.recurringGroceryId ?? "none";
      const key = `${normalizedName}|${recipeKey}|${recurringKey}`;

      if (!existingByKey.has(key)) {
        existingByKey.set(key, grocery);
      }
    }
  }

  const groceriesToCreate: Array<{
    id: string;
    groceries: {
      householdId: string;
      userId: string;
      name: string | null;
      ingredientAliasId?: string | null;
      ingredientId?: string | null;
      unit: string | null;
      amount: number | null;
      purchaseAmount?: number | null;
      isDone: boolean;
      recipeIngredientId: string | null;
      recurringGroceryId: string | null;
      storeId: string | null;
    };
  }> = [];
  const groceriesToUpdate: Array<{ id: string; amount: number | null; storeId?: string | null }> =
    [];
  const returnIds: string[] = [];
  const unamounted: string[] = [];

  for (const [index, grocery] of parts.entries()) {
    const normalizedName = mergeKey(grocery.name);
    const recipeKey = grocery.recipeIngredientId ?? "manual";
    const recurringKey = grocery.recurringGroceryId ?? "none";
    const lookupKey = normalizedName ? `${normalizedName}|${recipeKey}|${recurringKey}` : null;
    const existing = lookupKey ? existingByKey.get(lookupKey) : null;

    const shouldMerge =
      existing &&
      !existing.isDone &&
      existing.purchaseAmount == null &&
      grocery.purchaseAmount == null &&
      // An older row may still hold the word as typed ("EL" for "tablespoon").
      normalizeUnitForGrouping(existing.unit, units) ===
        normalizeUnitForGrouping(grocery.unit, units);

    if (shouldMerge && existing) {
      const existingAmount = existing.amount ?? 1;
      const newAmount = grocery.amount ?? 1;
      const mergedAmount = existingAmount + newAmount;

      const mergedStoreId = grocery.storeId ?? existing.storeId;
      // A repeat of a line this batch creates adds to that line before it is inserted.
      const pending = groceriesToCreate.find((created) => created.id === existing.id);

      if (pending) {
        pending.groceries.amount = mergedAmount;
        pending.groceries.storeId = mergedStoreId;
      } else {
        if (existing.amount === null) unamounted.push(existing.id);
        groceriesToUpdate.push({ id: existing.id, amount: mergedAmount, storeId: mergedStoreId });
      }
      returnIds.push(existing.id);
      existingByKey.set(lookupKey!, {
        ...existing,
        amount: mergedAmount,
        storeId: mergedStoreId,
      });
      continue;
    }

    const id = grocery.id ?? crypto.randomUUID();
    const storeId: string | null = grocery.storeId ?? null;

    groceriesToCreate.push({
      id,
      groceries: {
        householdId: ctx.householdId,
        userId: ctx.user.id,
        name: grocery.name,
        // Each new line's name is resolved to an Ingredient Alias, the way the
        // household's recipe lines are (ADR-0037). A merged line keeps its own.
        ...ingredientColumns(aliases[index]),
        unit: grocery.unit,
        amount: grocery.amount,
        purchaseAmount: grocery.purchaseAmount,
        isDone: grocery.isDone ?? false,
        recipeIngredientId: grocery.recipeIngredientId ?? null,
        recurringGroceryId: grocery.recurringGroceryId ?? null,
        storeId,
      },
    });
    returnIds.push(id);

    if (lookupKey) {
      existingByKey.set(lookupKey, {
        id,
        name: grocery.name,
        unit: grocery.unit,
        amount: grocery.amount,
        purchaseAmount: grocery.purchaseAmount,
        isDone: grocery.isDone ?? false,
        recipeIngredientId: grocery.recipeIngredientId ?? null,
        recurringGroceryId: null,
        storeId,
        sortOrder: 0,
      });
    }
  }

  // A line added without a Store goes where the household sends its food.
  for (const { groceries: grocery } of groceriesToCreate) {
    if (!grocery.storeId && grocery.name) {
      const preference = await findStore({ id: grocery.ingredientId, name: grocery.name });

      grocery.storeId = preference?.storeId ?? null;
    }
  }

  return { groceriesToCreate, groceriesToUpdate, returnIds, unamounted };
}

/** The Store each of these lines goes to if added now, by the add's own plan, writing nothing. A
 * name the add splits into several foods has no one Store, and no answer. */
export async function plannedStores(
  ctx: GroceryProcedureContext,
  asked: z.infer<typeof SpokenGroceriesSchema>
): Promise<Array<{ id: string; name: string; unit: string | null; storeId: string | null }>> {
  const units = await getUnits();
  const lines = asked.map(({ name, unit, storeId }) => ({
    name,
    unit: storedUnit(unit, units),
    storeId,
    amount: null,
    isDone: false,
  }));
  const parts = await groceryParts(ctx.householdId, lines);
  const all = parts.flat();
  const actor = { userId: ctx.user.id, householdId: ctx.householdId };
  const foods = await resolveGroceryNames(all, actor, "plan");
  const findStore = ingredientStoreFinder(ctx.householdId);
  const plan = await planAdds(ctx, all, foods, undefined, units, findStore);
  const storeOf = new Map([
    ...plan.groceriesToUpdate.map(({ id, storeId }) => [id, storeId] as const),
    ...plan.groceriesToCreate.map(({ id, groceries }) => [id, groceries.storeId] as const),
  ]);
  const ids = parts.map((own) => plan.returnIds.splice(0, own.length)[0]!);

  return asked.flatMap(({ id, name, unit }, index) =>
    parts[index]!.length > 1 ? [] : [{ id, name, unit, storeId: storeOf.get(ids[index]!) ?? null }]
  );
}

/** The food of each share these meals have, its name resolved as an added grocery's is. */
export async function resolveMealFoods(
  ctx: GroceryProcedureContext,
  mealIds: readonly string[]
): Promise<MealFoods> {
  const shares = await listMealShareNames(ctx.householdId, mealIds);

  if (shares.length === 0) return new Map();
  const foods = await resolveGroceryNames(shares, {
    userId: ctx.user.id,
    householdId: ctx.householdId,
  });

  return new Map(shares.map((share, index) => [share.id, foods[index] ?? null]));
}

/** What an add wrote, as bringing its meals to their servings of now left it. */
function asFollowed(
  merged: GroceryDto[],
  made: CreatedGroceries,
  { changed, deletedIds, created, shifted }: FollowedGroceries
): { merged: GroceryDto[]; made: CreatedGroceries } {
  const latest = new Map([...changed, ...shifted].map((row) => [row.id, row]));
  const left = (rows: GroceryDto[]) =>
    rows.flatMap((row) => (deletedIds.includes(row.id) ? [] : [latest.get(row.id) ?? row]));
  const written = new Set([...merged, ...made.created, ...made.shifted].map((row) => row.id));
  const others = [...latest.values()].filter((row) => !written.has(row.id));

  return {
    merged: [...left(merged), ...others],
    made: { created: [...left(made.created), ...created], shifted: left(made.shifted) },
  };
}

export async function createGroceriesData(
  ctx: GroceryProcedureContext,
  asked: Array<z.infer<typeof GroceryCreateSchema>>,
  edit?: GroceryEdit
) {
  // A new line from a recipe only while the household may view it; else as if it were gone.
  const fromRecipes = [
    ...new Set(
      asked.flatMap((g) =>
        g.recipeIngredientId && g.recipeIngredientId !== edit?.keptRecipeLine
          ? [g.recipeIngredientId]
          : []
      )
    ),
  ];
  const lines = await getRecipeInfoForGroceries(fromRecipes, ctx.householdId);

  // Added for a meal it still lands, on no recipe line and following nothing: one line gone since a
  // device Queued it would else refuse the whole add for good.
  const isGone = (g: (typeof asked)[number]) =>
    !!g.recipeIngredientId &&
    fromRecipes.includes(g.recipeIngredientId) &&
    !lines.has(g.recipeIngredientId);

  if (asked.some((g) => isGone(g) && !g.plannedMeal)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
  }
  const units = await getUnits();
  // A line from a recipe only shared with the household lists as hand-added: no reference to it.
  // Every unit is stored as its id ("EL" is "tablespoon").
  const input = asked.map((g) => ({
    ...g,
    unit: storedUnit(g.unit, units),
    lineGone: isGone(g),
    ...(isGone(g) || (g.recipeIngredientId && lines.get(g.recipeIngredientId)?.usable === false)
      ? { recipeIngredientId: null }
      : {}),
  }));

  // A Store the client files a grocery under is the household's own; the
  // grocery is priced through it, and another household's Store is not a
  // heading here.
  const named = new Set(input.map((grocery) => grocery.storeId).filter((id): id is string => !!id));

  for (const storeId of named) await assertStoreAccess(ctx, storeId);
  // So is a recurring grocery it says the line repeats.
  const repeating = new Set(input.flatMap((grocery) => grocery.recurringGroceryId ?? []));

  for (const recurringGroceryId of repeating) await assertRecurringAccess(ctx, recurringGroceryId);

  // A Grocery names one food: a name whose words join foods is a grocery per food, merged alone.
  const parts = (await groceryParts(ctx.householdId, input)).flat();
  const mealIds = [...new Set(parts.flatMap(({ plannedMeal }) => plannedMeal?.id ?? []))];

  // Each part is resolved before the list is locked, as any may become a new line (ADR-0037).
  const written = await writeResolved(
    async () => ({
      aliases: await resolveGroceryNames([...parts, ...(edit ? [edit.name] : [])], {
        userId: ctx.user.id,
        householdId: ctx.householdId,
      }),
      foods: await resolveMealFoods(ctx, mealIds),
    }),
    ({ aliases, foods }) =>
      // One transaction writes the edit, the merges and the new lines, the list locked first.
      withTransaction(async (tx) => {
        const held = fromRecipes.filter((lineId) => lines.has(lineId));

        await lockPlanAndGroceries(tx, ctx.householdId, mealIds, held);
        const meals = await holdMeals(tx, ctx.householdId, mealIds);

        // The edit's name was resolved last.
        const edited = edit && (await edit.write(ingredientColumns(aliases.at(-1)), tx));
        const noneMade: CreatedGroceries = { created: [], shifted: [] };

        // A stale edit wrote nothing, and its other foods are not written either.
        if (edited === null)
          return {
            edited,
            returnIds: [],
            merged: [],
            made: noneMade,
            deletedIds: [],
            added: { shareIds: [], unamounted: [] },
            put: [],
          };

        const findStore = ingredientStoreFinder(ctx.householdId, tx);
        const adds = (
          await withoutAddedElsewhere(
            tx,
            parts.map((part, index) => ({ ...part, alias: aliases[index] ?? null }))
          )
        ).map((add) => (add.lineGone ? { ...add, plannedMeal: null } : add));
        const { groceriesToCreate, groceriesToUpdate, returnIds, unamounted } = await planAdds(
          ctx,
          adds,
          adds.map(({ alias }) => alias),
          edit,
          units,
          findStore,
          tx
        );

        let merged =
          groceriesToUpdate.length > 0
            ? await updateGroceries(groceriesToUpdate, ctx.householdId, tx)
            : [];
        let made =
          groceriesToCreate.length > 0
            ? await createGroceries(groceriesToCreate, ctx.householdId, tx)
            : noneMade;
        const { followed, shareIds, put } = await landMealAdds(tx, ctx.householdId, ctx.user.id, {
          meals,
          adds: adds.map((part, index) => ({ ...part, groceryId: returnIds[index]! })),
          mergedIds: [...new Set(merged.map((grocery) => grocery.id))],
          foods,
          findStore,
        });

        for (const change of followed) ({ merged, made } = asFollowed(merged, made, change));
        const deletedIds = followed.flatMap((change) => change.deletedIds);

        return {
          edited,
          returnIds: returnIds.filter((id) => !deletedIds.includes(id)),
          merged,
          made,
          deletedIds,
          added: { shareIds, unamounted },
          put,
        };
      })
  );
  const { edited, returnIds, merged, made, deletedIds, added, put } = written;
  const editedRows = edited ? [edited] : [];
  let updatedGroceries: GroceryDto[] = [...editedRows, ...merged];
  const createdGroceries: GroceryDto[] = made.created;

  if (merged.length > 0) {
    log.info({ userId: ctx.user.id, count: merged.length }, "Groceries merged");
  }

  if (updatedGroceries.length > 0) {
    void groceries.publish(
      "updated",
      {
        changedGroceries: updatedGroceries,
      },
      { householdId: ctx.householdId }
    );
  }

  if (createdGroceries.length > 0) {
    log.info({ userId: ctx.user.id, count: createdGroceries.length }, "Groceries created");
    void groceries.publish(
      "created",
      {
        groceries: createdGroceries,
      },
      { householdId: ctx.householdId }
    );
  }

  // Making room at the top moved every active sibling's sort order, so the
  // shifted rows ride back on the answer and out to the household as an
  // update; a row merged and then shifted is reported as the shift left it.
  if (made.shifted.length > 0) {
    const shiftedIds = new Set(made.shifted.map((grocery) => grocery.id));

    updatedGroceries = [
      ...updatedGroceries.filter((grocery) => !shiftedIds.has(grocery.id)),
      ...made.shifted,
    ];
    void groceries.publish(
      "updated",
      {
        changedGroceries: made.shifted,
      },
      { householdId: ctx.householdId }
    );
  }

  if (deletedIds.length > 0) {
    void groceries.publish("deleted", { groceryIds: deletedIds }, { householdId: ctx.householdId });
  }

  const groceriesById = new Map<string, GroceryDto>();

  for (const grocery of [...updatedGroceries, ...createdGroceries]) {
    groceriesById.set(grocery.id, grocery);
  }

  const returnedGroceries = returnIds
    .map((id) => groceriesById.get(id))
    .filter((grocery): grocery is GroceryDto => grocery !== undefined);

  // A name the Store already knows is priced in this same response, with no
  // outbound request; a name it does not goes to the lookup queue, so adding
  // six things in a row stays as fast as it was. An edited name asks anew.
  const prices =
    (await afterCommit(ctx, "pricing groceries", () =>
      noticeGroceries(ctx, [...editedRows, ...returnedGroceries])
    )) ?? [];

  return {
    edited,
    ids: returnIds,
    createdGroceries,
    updatedGroceries,
    returnedGroceries,
    prices,
    added,
    put,
  };
}

/** Tells the household what a change of a Planned Meal did to its groceries. */
export async function announceFollowedGroceries(
  ctx: GroceryProcedureContext,
  followed: FollowedGroceries | null | undefined
): Promise<void> {
  if (!followed) return;
  const { created, deletedIds, shifted } = followed;
  const to = { householdId: ctx.householdId };
  // A line changed and then shifted is as the shift left it.
  const shiftedIds = new Set(shifted.map((grocery) => grocery.id));
  const changedGroceries = [
    ...followed.changed.filter((grocery) => !shiftedIds.has(grocery.id)),
    ...shifted,
  ];

  if (created.length > 0) void groceries.publish("created", { groceries: created }, to);
  if (changedGroceries.length > 0) void groceries.publish("updated", { changedGroceries }, to);
  if (deletedIds.length > 0) void groceries.publish("deleted", { groceryIds: deletedIds }, to);
  await afterCommit(ctx, "pricing a meal's groceries", () => noticeGroceries(ctx, created));
}

export async function toggleGroceriesData(
  ctx: GroceryProcedureContext,
  input: z.infer<typeof GroceryToggleSchema>,
  { rejectMissing = false } = {}
) {
  const { groceries: toggles, isDone } = input;
  const groceryIds = toggles.map((grocery) => grocery.id);
  const versionById = new Map(toggles.map((grocery) => [grocery.id, grocery.version]));

  log.debug({ userId: ctx.user.id, count: groceryIds.length, isDone }, "Toggling groceries");

  // A line another member deleted lost to an earlier write: it is left out and answers stale.
  const present = await groceriesOfHousehold(ctx, groceryIds);

  if (rejectMissing && present.size !== groceryIds.length) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Some groceries not found" });
  }

  const existingGroceries =
    present.size > 0 ? await getGroceriesByIds([...present], ctx.householdId) : [];

  // Only what a toggle changes: the row read back hides a recipe out of view, which stays stored.
  const updatedGroceries = existingGroceries.map((grocery) => ({
    id: grocery.id,
    version: versionById.get(grocery.id) ?? grocery.version,
    isDone,
  }));

  const parsed = z.array(GroceryUpdateBaseSchema).safeParse(updatedGroceries);

  if (!parsed.success) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid data" });
  }

  const lines = parsed.data as GroceryUpdateDto[];
  let updated: GroceryDto[] = [];
  let followed: FollowedGroceries[] = [];

  if (lines.length > 0 && isDone) updated = await updateGroceries(lines, ctx.householdId);
  else if (lines.length > 0) {
    ({ unticked: updated, followed } = await untickGroceries(lines, ctx.householdId));
  }
  const stale = updated.length !== groceryIds.length;

  if (stale) {
    log.info(
      {
        userId: ctx.user.id,
        requestedCount: groceryIds.length,
        updatedCount: updated.length,
      },
      updated.length === 0
        ? "Stale grocery toggle; requesting client refresh"
        : "Grocery toggle partially applied due to stale versions; requesting client refresh"
    );
    void groceries.publish(
      "stale",
      {
        reason: "Groceries were updated elsewhere",
      },
      { householdId: ctx.householdId }
    );
  }

  log.debug({ userId: ctx.user.id, count: updated.length, isDone }, "Groceries toggled");

  const none: CreatedGroceries = { created: [], shifted: [] };

  for (const change of followed) updated = asFollowed(updated, none, change).merged;
  const deletedIds = followed.flatMap((change) => change.deletedIds);

  if (updated.length > 0) {
    void groceries.publish(
      "updated",
      {
        changedGroceries: updated,
      },
      { householdId: ctx.householdId }
    );
  }
  if (deletedIds.length > 0) {
    void groceries.publish("deleted", { groceryIds: deletedIds }, { householdId: ctx.householdId });
  }

  return { groceries: updated, stale };
}

/** Deletes groceries; a bulk removal passes `remember` to keep them as Archived Groceries.
 * Either way other members hear `deleted`. */
export async function deleteGroceriesData(
  ctx: GroceryProcedureContext,
  input: z.infer<typeof GroceryDeleteSchema>,
  { remember = false, rejectMissing = false } = {}
) {
  const groceryIds = input.groceries.map((grocery) => grocery.id);

  log.info({ userId: ctx.user.id, count: groceryIds.length }, "Deleting groceries");

  // A line already gone is a delete that already happened: it is skipped, not stale.
  const present = await groceriesOfHousehold(ctx, groceryIds);

  if (rejectMissing && present.size !== groceryIds.length) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Some groceries not found" });
  }

  const result = await deleteGroceryByIds(
    input.groceries.filter((grocery) => present.has(grocery.id)),
    ctx.householdId,
    { remember, doneIn: input.done, clearId: remember ? input.id : undefined }
  );

  if (result.staleIds.length > 0) {
    log.info(
      { userId: ctx.user.id, staleGroceryIds: result.staleIds },
      "Stale grocery delete mutations; requesting client refresh"
    );
    void groceries.publish(
      "stale",
      {
        reason: "Groceries were updated elsewhere",
      },
      { householdId: ctx.householdId }
    );
  }

  if (result.deletedIds.length > 0) {
    log.info({ userId: ctx.user.id, count: result.deletedIds.length }, "Groceries deleted");
    void groceries.publish(
      "deleted",
      { groceryIds: result.deletedIds },
      { householdId: ctx.householdId }
    );
  }

  return result;
}

export async function assignGroceryToStoreData(
  ctx: GroceryProcedureContext,
  input: z.infer<typeof AssignGroceryToStoreInputSchema>,
  { rejectMissing = false } = {}
) {
  const { groceryId, storeId, savePreference, version } = input;

  log.debug({ userId: ctx.user.id, groceryId, storeId }, "Assigning grocery to store");

  // A line another member deleted lost to an earlier write: stale, as a changed version is.
  const exists = (await groceriesOfHousehold(ctx, [groceryId])).has(groceryId);

  if (rejectMissing && !exists) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Grocery not found" });
  }
  if (storeId) await assertStoreAccess(ctx, storeId);

  const updated = exists
    ? await assignGroceryToStore(groceryId, storeId, ctx.householdId, version)
    : null;

  if (!updated) {
    log.info(
      { userId: ctx.user.id, groceryId, storeId, version },
      "Stale grocery assign-to-store; requesting client refresh"
    );
    void groceries.publish(
      "stale",
      {
        reason: "Grocery was updated elsewhere",
      },
      { householdId: ctx.householdId }
    );

    return null;
  }

  log.info({ userId: ctx.user.id, groceryId, storeId }, "Grocery assigned to store");

  // Moving a grocery to another Store asks that Store a new question; the old
  // Store's answer was never about this one.
  await afterCommit(ctx, "pricing and remembering the Store", async () => {
    await noticeGroceries(ctx, [updated]);
    if (savePreference) {
      await rememberStorePreference(ctx.householdId, ctx.user.id, updated.ingredientId, storeId);
    }
  });

  void groceries.publish(
    "updated",
    {
      changedGroceries: [updated],
    },
    { householdId: ctx.householdId }
  );

  return updated;
}
