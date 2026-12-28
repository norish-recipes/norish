import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { GroceryDto, RecurringGroceryDto } from "@norish/shared/contracts";
import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import type { MealAdd } from "@norish/shared/contracts/zod";
import type { AppRouter } from "@norish/trpc/client";
import { recurrencePatternOf } from "@norish/shared/contracts/recurrence";
import { bySortOrder } from "@norish/shared/lib/grocery-grouping";
import { mergeKey } from "@norish/shared/lib/grocery-names";
import { parseEditedGroceryLine, storedUnit } from "@norish/shared/lib/ingredient-line";
import { createClientLogger } from "@norish/shared/lib/logger";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import { calculateNextOccurrence, getTodayString } from "@norish/shared/lib/recurrence/calculator";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type {
  GroceriesData,
  GroceriesMutationsResult,
  GroceryCreateData,
  UndoableAdd,
} from "./types";
import { useUnitsQuery } from "../config";
import {
  markHousehold,
  mayRestore,
  shouldPreserveOptimisticUpdate,
} from "../offline/optimistic-updates";
import { AFTER_ORDERED_WRITES, TIMED_WRITE } from "../offline/outbox-link";
import { olderThanHeld } from "../offline/version-order";
import { writeOverRead } from "../offline/write-over-read";
import { PANTRY_WRITES_SCOPE, PLAN_WRITES_SCOPE, writesSettled } from "../offline/write-scopes";
import { toastFailure, usePlatform } from "../platform";
import { rereadInWindow } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import { projectedMutation } from "../trpc/projected-mutation";
import { mealsOf, useNoteAddedMeals } from "./use-added-meals";

const log = createClientLogger("GroceriesMutations");

/** Whether the servings these rows are for were saved; they wait for it as they are sent. */
const servingsSavedFor = new WeakMap<object, Promise<boolean>>();
export const SERVINGS_REFUSED = new Error("The planned meal's servings were not saved");

/** One at a time, in the order made: each write is sent at the version the one before it bumped in
 * the cache, so one sent ahead would be refused as stale. */
const GROCERY_WRITES_SCOPE = { id: "grocery-writes" };

/** In order with the other grocery writes, and Queued behind a Pantry write that waits. */
const AFTER_PANTRY = { scope: GROCERY_WRITES_SCOPE, trpc: { context: AFTER_ORDERED_WRITES } };

/** In order with them too; the Outbox Queues it behind the creation of a meal it names. */
const AFTER_PLAN = { scope: GROCERY_WRITES_SCOPE, trpc: { context: TIMED_WRITE } };

type CreateGroceriesResult =
  | string[]
  | {
      ids: string[];
      returnedGroceries?: GroceryDto[];
      createdGroceries?: GroceryDto[];
      updatedGroceries?: GroceryDto[];
      added?: MealAdd;
    };

type CreateRecurringResult = {
  recurringGrocery: RecurringGroceryDto;
  grocery: GroceryDto;
  /** The siblings the new line shifted down, at their new sort order. */
  shifted?: GroceryDto[];
};

function createOptimisticGrocery({
  id,
  name,
  amount,
  unit,
  isDone,
  storeId,
  recipeIngredientId = null,
  purchaseAmount,
}: {
  id: string;
  name: string | null;
  amount: number | null;
  unit: string | null;
  isDone: boolean;
  storeId: string | null;
  recipeIngredientId?: string | null;
  purchaseAmount?: number | null;
}): GroceryDto {
  return {
    id,
    version: 1,
    name,
    amount,
    purchaseAmount,
    unit,
    isDone,
    recipeIngredientId,
    recurringGroceryId: null,
    storeId,
    sortOrder: 0,
  };
}

function normalizeCreateResult(result: CreateGroceriesResult) {
  if (Array.isArray(result)) {
    return {
      ids: result,
      returnedGroceries: [] as GroceryDto[],
      createdGroceries: [] as GroceryDto[],
      updatedGroceries: [] as GroceryDto[],
    };
  }

  const createdGroceries = result.createdGroceries ?? [];
  const updatedGroceries = result.updatedGroceries ?? [];

  return {
    ids: result.ids,
    returnedGroceries: result.returnedGroceries ?? [...updatedGroceries, ...createdGroceries],
    createdGroceries,
    updatedGroceries,
  };
}

function getStoreKey(storeId: string | null) {
  return storeId ?? "__no_store__";
}

/** The Store of the open line with this name, which one more of it joins. */
function findCachedStoreIdForName(name: string | null | undefined, groceries: GroceryDto[]) {
  const nameKey = mergeKey(name);

  if (!nameKey) return null;

  const match = groceries.find(
    (grocery) => !grocery.isDone && grocery.storeId && mergeKey(grocery.name) === nameKey
  );

  return match?.storeId ?? null;
}

/** New rows go on top, and the open rows of each Store they join move down to make room. */
export function applyCreatedGroceriesToCache(
  groceries: GroceryDto[],
  createdGroceries: GroceryDto[]
) {
  if (createdGroceries.length === 0) return groceries;

  const createdIds = new Set(createdGroceries.map((grocery) => grocery.id));
  const listed = new Set(groceries.map((grocery) => grocery.id));
  const createdCountByStore = new Map<string, number>();

  for (const grocery of createdGroceries) {
    if (grocery.isDone || listed.has(grocery.id)) continue;

    const storeKey = getStoreKey(grocery.storeId);

    createdCountByStore.set(storeKey, (createdCountByStore.get(storeKey) ?? 0) + 1);
  }

  const shifted = groceries.map((grocery) => {
    if (grocery.isDone || createdIds.has(grocery.id)) return grocery;

    const createdCount = createdCountByStore.get(getStoreKey(grocery.storeId)) ?? 0;

    return createdCount > 0 ? { ...grocery, sortOrder: grocery.sortOrder + createdCount } : grocery;
  });

  return upsertServerRows(shifted, createdGroceries);
}

/** Each row the server sent, merged over the row the list holds unless that one is newer. */
export function mergeServerRows<T extends { id: string; version: number }>(
  rows: T[],
  changed: readonly T[]
): T[] {
  const byId = new Map(changed.map((row) => [row.id, row]));

  return rows.map((row) => {
    const next = byId.get(row.id);

    return next && !olderThanHeld(next.version, row.version) ? { ...row, ...next } : row;
  });
}

/** The rows the server sent: one the list holds is merged over, the rest go on top. */
export function upsertServerRows<T extends { id: string; version: number }>(
  rows: T[],
  incoming: readonly T[]
): T[] {
  const held = new Set(rows.map((row) => row.id));

  return [...incoming.filter((row) => !held.has(row.id)), ...mergeServerRows(rows, incoming)];
}

function reconcileCreatedGroceries(prev: GroceriesData, result: CreateGroceriesResult, was: Undo) {
  const optimisticGroceries = was.created;
  const { ids, returnedGroceries, createdGroceries, updatedGroceries } =
    normalizeCreateResult(result);
  const returnedById = new Map(returnedGroceries.map((grocery) => [grocery.id, grocery]));
  const createdById = new Map(createdGroceries.map((grocery) => [grocery.id, grocery]));
  const updatedById = new Map(updatedGroceries.map((grocery) => [grocery.id, grocery]));
  // An optimistic row the server created stays, for its answer to merge over by version.
  let groceries = prev.groceries.filter(
    (grocery) =>
      createdById.has(grocery.id) ||
      !optimisticGroceries.some((optimistic) => optimistic.id === grocery.id)
  );

  // New lines a meal needed beside those sent, as its servings changed meanwhile.
  const createdToInsert = createdGroceries.filter(
    ({ id }) => !ids.includes(id) && !was.gone.has(id)
  );

  // A name joining foods comes back as a grocery per food, so ids pair with what was sent only 1:1.
  const paired = ids.length === optimisticGroceries.length;

  ids.forEach((id, index) => {
    const optimistic = paired ? optimisticGroceries[index] : undefined;
    const grocery = returnedById.get(id) ?? (optimistic && { ...optimistic, id });

    if (!grocery || was.gone.has(id)) return;

    const created = createdById.get(id);

    if (created) {
      createdToInsert.push(created);
    } else if (groceries.some((existing) => existing.id === id)) {
      groceries = mergeServerRows(groceries, [grocery]);
    } else if (!updatedById.has(id)) {
      createdToInsert.push(grocery);
    }
  });

  // The rows the new ones moved down come back as the server left them, over the shift guessed here.
  return {
    ...prev,
    groceries: mergeServerRows(
      applyCreatedGroceriesToCache(groceries, createdToInsert),
      updatedGroceries
    ),
  };
}

function applyRecurringCreatedToCache(
  prev: GroceriesData,
  result: CreateRecurringResult,
  gone: Set<string>
) {
  const { grocery, recurringGrocery } = result;

  return {
    ...prev,
    // The siblings the new line shifted down: what the server says they are
    // now replaces the shift guessed here.
    groceries: mergeServerRows(
      applyCreatedGroceriesToCache(prev.groceries, gone.has(grocery.id) ? [] : [grocery]),
      result.shifted ?? []
    ),
    recurringGroceries: gone.has(recurringGrocery.id)
      ? prev.recurringGroceries
      : upsertServerRows(prev.recurringGroceries, [recurringGrocery]),
  };
}

/** What an add put on each line it landed on, by the server's answer; an add of no amount counts as one. */
function amountsPut(
  rows: ReadonlyArray<{ amount?: number | null }>,
  result: CreateGroceriesResult
): Map<string, number> {
  const { ids, createdGroceries } = normalizeCreateResult(result);
  const put = new Map<string, number>();

  // A name joining foods comes back as a grocery per food, so ids pair with what was sent only 1:1.
  if (ids.length === rows.length) {
    ids.forEach((id, index) => put.set(id, (put.get(id) ?? 0) + (rows[index]!.amount ?? 1)));
  }
  for (const { id, amount } of createdGroceries) put.set(id, amount ?? 1);

  return put;
}

/** The list without what an add put on its open lines; one that holds nothing else goes. */
const withoutAdd = (groceries: GroceryDto[], { added, amounts }: UndoableAdd) =>
  groceries.flatMap((grocery) => {
    const put = amounts.get(grocery.id);

    if (put === undefined || grocery.isDone) return [grocery];
    const left = Math.round(((grocery.amount ?? 0) - put) * 1000) / 1000;
    // A merge counts a line without an amount as one: such a line has none again.
    const amount = left === 1 && added.unamounted.includes(grocery.id) ? null : left;

    return left > 0 ? [{ ...grocery, amount, version: grocery.version + 1 }] : [];
  });

/** A clear to take back: its id, and what it took off the list as this reader held it. */
type ClearedLines = {
  clearId: string;
  lines: GroceryDto[];
  recipeMap: GroceriesData["recipeMap"];
  /** Takes it back again, once this failed. */
  retry: () => void;
};

/** The list with a clear's lines back in their places, a version on as the server restores them. */
const withCleared = (prev: GroceriesData, { lines, recipeMap }: ClearedLines): GroceriesData => ({
  ...prev,
  groceries: upsertServerRows(
    prev.groceries,
    lines.map((line) => ({ ...line, version: line.version + 1 }))
  ).sort(bySortOrder),
  // A reread since the clear no longer names their recipes.
  recipeMap: { ...recipeMap, ...prev.recipeMap },
});

/** A grocery as an edit leaves it: name, amount and unit, and the store and pack size if sent. */
function withEdit(
  grocery: GroceryDto,
  edit: Partial<Pick<GroceryDto, "name" | "amount" | "unit">>,
  storeId: string | null | undefined,
  purchaseAmount: number | null | undefined
): GroceryDto {
  return {
    ...grocery,
    ...edit,
    ...(purchaseAmount !== undefined ? { purchaseAmount } : {}),
    ...(storeId !== undefined ? { storeId } : {}),
    version: grocery.version + 1,
  };
}

/** A write's undo: the lists before it, and the rows a create wrote for its answer to replace. */
type Undo = HouseholdMark & {
  groceries: GroceryDto[];
  recurringGroceries: RecurringGroceryDto[];
  created: GroceryDto[];
  /** Ids a `deleted` event named while this write was on its way: its answer adds none of them. */
  gone: Set<string>;
  /** An earlier write's undo already put back lists from before this one. */
  undone: boolean;
};

/** The undos of the list writes still on their way, oldest first. */
const unsettled = new Set<Undo>();

/** Lists other writes hold for a rollback while on their way, such as a Store delete's. */
export const heldForRollback = new Set<{ groceries: GroceryDto[] }>();

/** The `gone` sets of the creates still on their way, grocery and Store alike. */
const awaitingAnswer = new Set<Set<string>>();

/** An id (grocery, recurring definition or Store) a `deleted` event named: no waiting answer adds it. */
export function markGone(ids: readonly string[]) {
  for (const gone of awaitingAnswer) ids.forEach((id) => gone.add(id));
}

/** A create's `gone` set, kept up to date until `stopAwaiting` is called with it. */
export function awaitAnswer(): Set<string> {
  const gone = new Set<string>();

  awaitingAnswer.add(gone);

  return gone;
}

export const stopAwaiting = (gone: Set<string>) => awaitingAnswer.delete(gone);

/** Takes what the server says is gone off the list and out of every waiting undo, and marks it gone:
 * groceries, and recurring definitions with the lines' links to them. */
export function removeGone(
  queryClient: QueryClient,
  listKey: QueryKey,
  {
    groceryIds = [],
    recurringIds = [],
  }: { groceryIds?: readonly string[]; recurringIds?: readonly string[] }
) {
  const without = (groceries: GroceryDto[]) =>
    groceries
      .filter((g) => !groceryIds.includes(g.id))
      .map((g) =>
        g.recurringGroceryId && recurringIds.includes(g.recurringGroceryId)
          ? { ...g, recurringGroceryId: null }
          : g
      );
  const withoutRecurring = (recurring: RecurringGroceryDto[]) =>
    recurring.filter((r) => !recurringIds.includes(r.id));

  for (const was of heldForRollback) was.groceries = without(was.groceries);
  for (const was of unsettled) {
    was.groceries = without(was.groceries);
    was.recurringGroceries = withoutRecurring(was.recurringGroceries);
  }
  markGone([...groceryIds, ...recurringIds]);
  queryClient.setQueryData<GroceriesData>(
    listKey,
    (prev) =>
      prev && {
        ...prev,
        groceries: without(prev.groceries),
        recurringGroceries: withoutRecurring(prev.recurringGroceries),
      }
  );
}

/** Putting back the lists from before this write took back every write begun after it too. */
function undoneWith(was: Undo) {
  let later = false;

  for (const other of unsettled) {
    if (later) other.undone = true;
    if (other === was) later = true;
  }
}

export function useGroceriesMutations(): GroceriesMutationsResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const noteAdded = useNoteAddedMeals();
  const { units } = useUnitsQuery();
  const { showError, toast } = usePlatform();
  const listKey = trpc.groceries.list.queryKey();

  // The list stays stale after a cancelled read, so the next mount or focus reads it again.
  const setGroceriesData = (
    updater: (prev: GroceriesData | undefined) => GroceriesData | undefined
  ) => writeOverRead(queryClient, listKey, updater);

  // An action reads the list from the cache when it runs, never by subscribing, so a component
  // that only acts doesn't re-render when the list changes.
  const held = () => queryClient.getQueryData<GroceriesData>(listKey);
  const versionOf = (rows: Array<{ id: string; version: number }>, id: string) =>
    rows.find((row) => row.id === id)?.version ?? 1;
  // The line as the server stores it, read against the row it edits, so the optimistic row
  // matches its answer.
  const parse = (raw: string, groceryId?: string) => {
    const row = held()?.groceries.find((grocery) => grocery.id === groceryId);
    const { name, amount, unit } = parseEditedGroceryLine(raw, row, units) ?? {
      name: raw.trim(),
      amount: null,
      unit: null,
    };

    return { name, amount, unit };
  };
  const groceryVersion = (id: string) => versionOf(held()?.groceries ?? [], id);
  const recurringVersion = (id: string) => versionOf(held()?.recurringGroceries ?? [], id);
  const withVersions = (ids: string[]) => ids.map((id) => ({ id, version: groceryVersion(id) }));

  /** Holds the lists as they are now, for this write's undo. */
  const hold = (created: GroceryDto[] = []): Undo => {
    const was = {
      groceries: held()?.groceries ?? [],
      recurringGroceries: held()?.recurringGroceries ?? [],
      created,
      gone: awaitAnswer(),
      undone: false,
      ...markHousehold(queryClient),
    };

    unsettled.add(was);

    return was;
  };
  /** Holds the lists, then writes this change over them. */
  const writeOver = (change: (prev: GroceriesData) => GroceriesData, created?: GroceryDto[]) => {
    const was = hold(created);

    setGroceriesData((prev) => prev && change(prev));

    return was;
  };
  const undo = (was: Undo) => {
    if (was.undone || !mayRestore(queryClient, was)) return;
    setGroceriesData(
      (prev) =>
        prev && { ...prev, groceries: was.groceries, recurringGroceries: was.recurringGroceries }
    );
    // The writes begun after this one: their own undo would put this one's change back.
    undoneWith(was);
  };
  const rejected = (
    error: unknown,
    was: Undo | undefined,
    reason = "The grocery change was not saved. Please try again.",
    tell?: () => void
  ) => {
    if (shouldPreserveOptimisticUpdate(error)) return;

    if (was) undo(was);
    log.error({ error }, "Failed to save grocery change");
    toastFailure(toast, error, tell ?? (() => showError(reason, "groceries-mutations")));
  };
  // Each write's undo sits in useMutation's own options, which run whatever is mounted: a `mutate`
  // call's own callbacks are dropped once its observer mutates again.
  const settles = {
    onError: (error: unknown, _input: unknown, was: Undo | undefined) => rejected(error, was),
    onSettled: (_r: unknown, _e: unknown, _i: unknown, was: Undo | undefined) => {
      if (!was) return;
      unsettled.delete(was);
      stopAwaiting(was.gone);
    },
  };
  const inOrder = { ...settles, scope: GROCERY_WRITES_SCOPE };
  const reconcileCreated = (result: CreateGroceriesResult, was: Undo) =>
    mayRestore(queryClient, was) &&
    setGroceriesData((prev) => prev && reconcileCreatedGroceries(prev, result, was));

  // Built before the first useMutation: options passed to trpc between hooks would keep the React
  // Compiler from memoising anything they capture, and every action would be new each render.
  const createOptions = trpc.groceries.create.mutationOptions({
    ...settles,
    onMutate: (rows) => {
      const groceries = held()?.groceries ?? [];
      // The id the row was sent with; a server-side duplicate merge may still answer another.
      const optimistic = rows.map((row) =>
        createOptimisticGrocery({
          id: row.id ?? createClientId(),
          name: row.name,
          amount: typeof row.amount === "number" ? row.amount : null,
          purchaseAmount: row.purchaseAmount,
          unit: row.unit,
          isDone: row.isDone ?? false,
          storeId: row.storeId ?? findCachedStoreIdForName(row.name, groceries),
        })
      );

      return writeOver(
        (prev) => ({
          ...prev,
          groceries: applyCreatedGroceriesToCache(prev.groceries, optimistic),
        }),
        optimistic
      );
    },
    onSuccess: (result: CreateGroceriesResult, _rows, was) => reconcileCreated(result, was),
  });
  // The same create, from rows already worked out: they go on top as they are.
  const createMany = (sent?: typeof AFTER_PANTRY | typeof AFTER_PLAN, quiet = false) =>
    trpc.groceries.create.mutationOptions({
      ...sent,
      onSettled: settles.onSettled,
      onMutate: (rows) => {
        const optimistic = rows.map((row) =>
          createOptimisticGrocery({
            id: row.id ?? createClientId(),
            name: row.name,
            amount: typeof row.amount === "number" ? row.amount : null,
            unit: row.unit,
            isDone: row.isDone ?? false,
            storeId: null,
            recipeIngredientId: row.recipeIngredientId ?? null,
          })
        );

        return writeOver(
          (prev) => ({ ...prev, groceries: [...optimistic, ...prev.groceries] }),
          optimistic
        );
      },
      onSuccess: (result: CreateGroceriesResult, rows, was) => {
        reconcileCreated(result, was);
        if (mayRestore(queryClient, was)) noteAdded(mealsOf(rows));
      },
      onError: (error, _rows, was) => {
        if (!quiet) rejected(error, was, "The groceries were not saved. Please try again.");
        else if (was && !shouldPreserveOptimisticUpdate(error)) undo(was);
      },
    });
  const createManyOptions = createMany();
  // Waits in its turn, so a later edit or deletion of what it creates waits behind it.
  const createAfter = (
    sent: typeof AFTER_PANTRY | typeof AFTER_PLAN,
    quiet?: boolean
  ): ReturnType<typeof createMany> => {
    const { mutationFn: sendCreate, ...options } = createMany(sent, quiet);

    return {
      ...options,
      mutationFn: async (rows, context) => {
        // A Planned Meal is stored before its lines, which would else follow nothing.
        const named = rows.some((row) => row.plannedMeal);

        await Promise.all([
          sent === AFTER_PANTRY && writesSettled(queryClient, PANTRY_WRITES_SCOPE),
          named && writesSettled(queryClient, PLAN_WRITES_SCOPE),
        ]);
        if ((await servingsSavedFor.get(rows)) === false) throw SERVINGS_REFUSED;
        if (!sendCreate) throw new Error("tRPC mutation options came without a mutationFn");

        return sendCreate(rows, context);
      },
    };
  };
  const createAfterPantryOptions = createAfter(AFTER_PANTRY);
  const createAfterPlanOptions = createAfter(AFTER_PLAN);
  const createForMealsOptions = createAfter(AFTER_PLAN, true);
  const undoAddOptions = {
    ...inOrder,
    ...projectedMutation(
      trpc.groceries.undoAdd.mutationOptions(),
      ({ added }: UndoableAdd) => added
    ),
    onMutate: (add: UndoableAdd) =>
      writeOver((prev) => ({ ...prev, groceries: withoutAdd(prev.groceries, add) })),
    onSuccess: (
      { updatedGroceries, deletedIds }: inferRouterOutputs<AppRouter>["groceries"]["undoAdd"],
      { amounts }: UndoableAdd,
      was: Undo
    ) => {
      void queryClient.invalidateQueries({ queryKey: trpc.groceries.addedMeals.pathKey() });
      if (!mayRestore(queryClient, was)) return;
      removeGone(queryClient, listKey, { groceryIds: deletedIds });
      setGroceriesData(
        (prev) => prev && { ...prev, groceries: upsertServerRows(prev.groceries, updatedGroceries) }
      );
      // A line taken off here that the server kept, as one ticked elsewhere is.
      const told = new Set([...deletedIds, ...updatedGroceries.map(({ id }) => id)]);
      const listed = new Set(held()?.groceries.map(({ id }) => id));

      if ([...amounts.keys()].some((id) => !told.has(id) && !listed.has(id))) {
        rereadInWindow(queryClient, [listKey]);
      }
    },
  };
  const createRecurringOptions = trpc.groceries.createRecurring.mutationOptions({
    ...settles,
    // Nothing is written before the answer, which says where the new line goes.
    onMutate: () => hold(),
    onSuccess: (result: CreateRecurringResult, _input, was) =>
      mayRestore(queryClient, was) &&
      setGroceriesData((prev) => prev && applyRecurringCreatedToCache(prev, result, was.gone)),
  });
  const toggleOptions = trpc.groceries.toggle.mutationOptions({
    ...inOrder,
    // The version is bumped, so a follow-up write to the row sends the one this write leaves.
    onMutate: ({ groceries: rows, isDone }) => {
      const ids = new Set(rows.map((row) => row.id));

      return writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries.map((g) =>
          ids.has(g.id) ? { ...g, isDone, version: g.version + 1 } : g
        ),
      }));
    },
  });
  const checkRecurringOptions = trpc.groceries.checkRecurring.mutationOptions({
    ...inOrder,
    onMutate: ({ recurringGroceryId, groceryId, isDone }) =>
      writeOver((prev) => {
        const groceries = prev.groceries.map((g) =>
          g.id === groceryId ? { ...g, isDone, version: g.version + 1 } : g
        );
        const recurring = prev.recurringGroceries.find((r) => r.id === recurringGroceryId);

        if (!isDone || !recurring) return { ...prev, groceries };

        const nextPlannedFor = calculateNextOccurrence(
          recurrencePatternOf(recurring),
          recurring.nextPlannedFor,
          recurring.nextPlannedFor
        );

        return {
          ...prev,
          groceries,
          recurringGroceries: prev.recurringGroceries.map((r) =>
            r.id === recurringGroceryId
              ? {
                  ...r,
                  nextPlannedFor,
                  lastCheckedDate: getTodayString(),
                  version: r.version + 1,
                }
              : r
          ),
        };
      }),
  });
  const updateOptions = trpc.groceries.update.mutationOptions({
    ...inOrder,
    onMutate: ({ groceryId, raw, storeId, purchaseAmount }) => {
      const edit = parse(raw, groceryId);

      return writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries.map((g) =>
          g.id === groceryId ? withEdit(g, edit, storeId, purchaseAmount) : g
        ),
      }));
    },
  });
  const updateRecurringOptions = trpc.groceries.updateRecurring.mutationOptions({
    ...inOrder,
    onMutate: ({ recurringGroceryId, groceryId, storeId, purchaseAmount, data }) =>
      writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries.map((g) =>
          g.id === groceryId ? withEdit(g, data, storeId, purchaseAmount) : g
        ),
        recurringGroceries: prev.recurringGroceries.map((r) =>
          r.id === recurringGroceryId ? { ...r, ...data, version: r.version + 1 } : r
        ),
      })),
  });
  // One atomic write: deleting the recurring row and the grocery's edit commit together, instead
  // of racing two version-guarded writes against the same rows.
  const detachRecurringOptions = trpc.groceries.detachRecurring.mutationOptions({
    ...inOrder,
    onMutate: ({ recurringGroceryId, groceryId, raw, storeId, purchaseAmount }) => {
      const edit = parse(raw, groceryId);

      return writeOver((prev) => ({
        ...prev,
        recurringGroceries: prev.recurringGroceries.filter((r) => r.id !== recurringGroceryId),
        groceries: prev.groceries.map((g) =>
          g.id === groceryId
            ? { ...withEdit(g, edit, storeId, purchaseAmount), recurringGroceryId: null }
            : g
        ),
      }));
    },
  });
  // Deleting and archiving both take the rows off the list.
  const offTheList = {
    ...inOrder,
    onMutate: ({ groceries: rows }: { groceries: Array<{ id: string }> }) => {
      const ids = new Set(rows.map((row) => row.id));

      return writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries.filter((g) => !ids.has(g.id)),
      }));
    },
  };
  const deleteOptions = trpc.groceries.delete.mutationOptions(offTheList);
  const clearOptions = trpc.groceries.clear.mutationOptions(offTheList);
  const undoClearOptions = {
    ...inOrder,
    ...projectedMutation(
      trpc.groceries.undoClear.mutationOptions(),
      ({ clearId }: ClearedLines) => ({ clearId })
    ),
    onMutate: (cleared: ClearedLines) => writeOver((prev) => withCleared(prev, cleared)),
    onError: (error: unknown, { retry }: ClearedLines, was: Undo | undefined) =>
      rejected(error, was, undefined, () =>
        toast.show({
          severity: "warning",
          title: toast.translate("groceries.page.undoFailed"),
          actionLabel: toast.translate("common.actions.retry"),
          onActionPress: retry,
        })
      ),
    onSuccess: (
      {
        restoredGroceries,
        updatedGroceries,
        deletedIds,
      }: inferRouterOutputs<AppRouter>["groceries"]["undoClear"],
      { lines }: ClearedLines,
      was: Undo
    ) => {
      if (!mayRestore(queryClient, was)) return;
      const restored = new Set(restoredGroceries.map(({ id }) => id));
      // A line the clear left on the list, or one another member took off it since.
      const isUnsure = lines.some(({ id }) => !restored.has(id) || was.gone.has(id));

      removeGone(queryClient, listKey, { groceryIds: deletedIds });
      setGroceriesData(
        (prev) =>
          prev && {
            ...prev,
            groceries: upsertServerRows(prev.groceries, [
              ...restoredGroceries,
              ...updatedGroceries,
            ]).sort(bySortOrder),
          }
      );
      if (isUnsure) rereadInWindow(queryClient, [listKey]);
      // Unless the clear itself failed: its lines never left.
      const neverLeft =
        was.undone || lines.some(({ id }) => was.groceries.some((g) => g.id === id));

      if (restored.size === 0 && !neverLeft) {
        toast.show({
          severity: "warning",
          title: toast.translate("groceries.page.nothingRestored"),
        });
      }
    },
  };
  const deleteRecurringOptions = trpc.groceries.deleteRecurring.mutationOptions({
    ...inOrder,
    onMutate: ({ recurringGroceryId }) =>
      writeOver((prev) => ({
        ...prev,
        recurringGroceries: prev.recurringGroceries.filter((r) => r.id !== recurringGroceryId),
        groceries: prev.groceries.filter((g) => g.recurringGroceryId !== recurringGroceryId),
      })),
  });
  const assignToStoreOptions = trpc.groceries.assignToStore.mutationOptions({
    ...inOrder,
    onMutate: ({ groceryId, storeId }) =>
      writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries.map((g) =>
          g.id === groceryId ? { ...g, storeId, version: g.version + 1 } : g
        ),
      })),
  });
  const reorderOptions = trpc.groceries.reorderInStore.mutationOptions({
    ...inOrder,
    onMutate: ({ updates }) => {
      const byId = new Map(updates.map((update) => [update.id, update]));

      return writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries
          .map((g) => {
            const update = byId.get(g.id);

            if (!update) return g;

            return {
              ...g,
              sortOrder: update.sortOrder,
              version: g.version + 1,
              ...(update.storeId !== undefined ? { storeId: update.storeId } : {}),
            };
          })
          .sort(bySortOrder),
      }));
    },
  });
  const markAllDoneOptions = trpc.groceries.markAllDone.mutationOptions({
    ...inOrder,
    onMutate: ({ storeId }) =>
      writeOver((prev) => ({
        ...prev,
        groceries: prev.groceries.map((g) =>
          g.storeId === storeId && !g.isDone ? { ...g, isDone: true, version: g.version + 1 } : g
        ),
      })),
  });

  const { mutateAsync: mutateCreate } = useMutation(createOptions);
  const { mutateAsync: mutateCreateMany } = useMutation(createManyOptions);
  const { mutateAsync: mutateCreateAfterPantry } = useMutation(createAfterPantryOptions);
  const { mutateAsync: mutateCreateAfterPlan } = useMutation(createAfterPlanOptions);
  const { mutateAsync: mutateCreateForMeals } = useMutation(createForMealsOptions);
  const { mutate: undoMealAdd } = useMutation(undoAddOptions);
  const { mutate: mutateCreateRecurring } = useMutation(createRecurringOptions);
  const { mutate: mutateToggle } = useMutation(toggleOptions);
  const { mutate: mutateCheckRecurring } = useMutation(checkRecurringOptions);
  const { mutate: mutateUpdate } = useMutation(updateOptions);
  const { mutate: mutateUpdateRecurring } = useMutation(updateRecurringOptions);
  const { mutate: mutateDetachRecurring } = useMutation(detachRecurringOptions);
  const { mutate: mutateDelete } = useMutation(deleteOptions);
  const { mutate: mutateClear } = useMutation(clearOptions);
  const { mutate: undoClear } = useMutation(undoClearOptions);
  const { mutate: mutateDeleteRecurring } = useMutation(deleteRecurringOptions);
  const { mutate: mutateAssignToStore } = useMutation(assignToStoreOptions);
  const { mutate: mutateReorder } = useMutation(reorderOptions);
  const { mutate: mutateMarkAllDone } = useMutation(markAllDoneOptions);

  const addGroceries: GroceriesMutationsResult["addGroceries"] = (lines) =>
    // One client-minted id for each sent row and its optimistic one.
    mutateCreate(
      lines.map((line) => ({
        ...line,
        id: createClientId(),
        unit: storedUnit(line.unit, units),
        isDone: false,
      }))
    ).then(() => true, shouldPreserveOptimisticUpdate);

  const createGrocery = (raw: string, storeId?: string | null, purchaseAmount?: number | null) => {
    const { name, amount, unit } = parse(raw);

    void addGroceries([
      {
        name,
        amount,
        ...(purchaseAmount !== undefined ? { purchaseAmount } : {}),
        unit,
        storeId: storeId ?? null,
      },
    ]);
  };

  const rowsOf = (groceryDataList: GroceryCreateData[]) =>
    groceryDataList.map((g) => ({
      id: createClientId(),
      name: g.name,
      amount: g.amount ?? null,
      unit: storedUnit(g.unit, units),
      isDone: g.isDone ?? false,
      recipeIngredientId: g.recipeIngredientId ?? null,
      lineFoodId: g.lineFoodId ?? null,
      plannedMeal: g.plannedMeal,
    }));

  const createGroceriesFromData = (
    groceryDataList: GroceryCreateData[],
    { afterPantry = false } = {}
  ): Promise<string[]> => {
    const afterPlan = groceryDataList.some((g) => g.plannedMeal);
    const mutateRows = afterPantry
      ? mutateCreateAfterPantry
      : afterPlan
        ? mutateCreateAfterPlan
        : mutateCreateMany;
    const rows = rowsOf(groceryDataList);

    return mutateRows(rows).then(
      (result: CreateGroceriesResult) => normalizeCreateResult(result).ids,
      (error: unknown) => {
        // Queued: the optimistic rows hold and their ids are the ones Replay inserts (ADR-0003),
        // so this is a tentative success.
        if (shouldPreserveOptimisticUpdate(error)) return rows.map((row) => row.id);
        throw error;
      }
    );
  };

  const addForMeals: GroceriesMutationsResult["addForMeals"] = (lines, servingsSaved) => {
    const rows = rowsOf(lines);

    if (servingsSaved) servingsSavedFor.set(rows, servingsSaved);

    return mutateCreateForMeals(rows).then(
      (result: CreateGroceriesResult) =>
        Array.isArray(result) || !result.added
          ? null
          : { added: result.added, amounts: amountsPut(rows, result) },
      (error: unknown) => {
        if (shouldPreserveOptimisticUpdate(error)) return null;
        if (error !== SERVINGS_REFUSED) {
          log.error({ error }, "Failed to add groceries for planned meals");
        }
        throw error;
      }
    );
  };

  const createRecurringGrocery = (
    raw: string,
    pattern: RecurrencePattern,
    storeId?: string | null,
    purchaseAmount?: number | null,
    groceryId?: string
  ): void => {
    const { name, amount, unit } = parse(raw, groceryId);

    mutateCreateRecurring({
      // Client-minted id for the recurring row, honoured on insert (ADR-0003).
      id: createClientId(),
      name,
      amount: amount ?? null,
      ...(purchaseAmount !== undefined ? { purchaseAmount } : {}),
      unit,
      recurrenceRule: pattern.rule,
      recurrenceInterval: pattern.interval || 1,
      recurrenceWeekday: pattern.weekday ?? null,
      nextPlannedFor: calculateNextOccurrence(pattern, getTodayString()),
      storeId: storeId ?? null,
    });
  };

  const toggleGroceries = (ids: string[], isDone: boolean) =>
    mutateToggle({ groceries: withVersions(ids), isDone });

  const toggleRecurringGrocery = (recurringGroceryId: string, groceryId: string, isDone: boolean) =>
    mutateCheckRecurring({
      recurringGroceryId,
      recurringVersion: recurringVersion(recurringGroceryId),
      groceryId,
      groceryVersion: groceryVersion(groceryId),
      isDone,
    });

  const updateGrocery = (
    id: string,
    raw: string,
    storeId?: string | null,
    purchaseAmount?: number | null
  ) =>
    mutateUpdate({
      groceryId: id,
      raw,
      purchaseAmount,
      version: groceryVersion(id),
      // Only when chosen: null is unsorted.
      ...(storeId !== undefined ? { storeId } : {}),
    });

  const updateRecurringGrocery = (
    recurringGroceryId: string,
    groceryId: string,
    raw: string,
    pattern: RecurrencePattern | null,
    storeId?: string | null,
    purchaseAmount?: number | null
  ) => {
    const versions = {
      recurringGroceryId,
      recurringVersion: recurringVersion(recurringGroceryId),
      groceryId,
      groceryVersion: groceryVersion(groceryId),
      purchaseAmount,
      ...(storeId !== undefined ? { storeId } : {}),
    };

    if (!pattern) {
      mutateDetachRecurring({ ...versions, raw });

      return;
    }
    const { name, amount, unit } = parse(raw, groceryId);

    mutateUpdateRecurring({
      ...versions,
      data: {
        name,
        amount: amount ?? null,
        unit,
        recurrenceRule: pattern.rule,
        recurrenceInterval: pattern.interval,
        recurrenceWeekday: pattern.weekday ?? null,
        nextPlannedFor: calculateNextOccurrence(pattern, getTodayString()),
      },
    });
  };

  const deleteGroceries = (ids: string[]) => mutateDelete({ groceries: withVersions(ids) });

  /** Clears these lines and offers Undo, which the member may press before the clear is answered. */
  const clear = (lines: GroceryDto[], done?: { storeId: string | null }) => {
    if (lines.length === 0) return;
    const clearId = createClientId();
    const recipeMap = held()?.recipeMap ?? {};
    const takeBack = () => undoClear({ clearId, lines, recipeMap, retry: takeBack });

    mutateClear({
      id: clearId,
      groceries: lines.map(({ id, version }) => ({ id, version })),
      ...(done && { done }),
    });
    toast.show({
      severity: "success",
      title: toast.translate("groceries.page.cleared", { count: lines.length }),
      actionLabel: toast.translate("groceries.pantry.undo"),
      onActionPress: takeBack,
    });
  };

  const clearGroceries = (ids?: string[]) =>
    clear((held()?.groceries ?? []).filter((grocery) => !ids || ids.includes(grocery.id)));

  const deleteRecurringGrocery = (recurringGroceryId: string) =>
    mutateDeleteRecurring({ recurringGroceryId, version: recurringVersion(recurringGroceryId) });

  const assignGroceryToStore = (groceryId: string, storeId: string | null, savePreference = true) =>
    mutateAssignToStore({ groceryId, version: groceryVersion(groceryId), storeId, savePreference });

  const reorderGroceriesInStore = (
    updates: { id: string; sortOrder: number; storeId?: string | null }[]
  ) =>
    mutateReorder({
      updates: updates.map((update) => ({ ...update, version: groceryVersion(update.id) })),
      savePreference: true,
    });

  // The rows the store holds as this reader sees them, each at its version.
  const inStore = (storeId: string | null, isDone: boolean) =>
    (held()?.groceries ?? []).filter(
      (grocery) => grocery.storeId === storeId && grocery.isDone === isDone
    );

  const markAllDoneInStore = (storeId: string | null) =>
    mutateMarkAllDone({
      storeId,
      groceries: inStore(storeId, false).map(({ id, version }) => ({ id, version })),
    });

  const clearDoneInStore = (storeId: string | null) => clear(inStore(storeId, true), { storeId });

  return {
    createGrocery,
    addGroceries,
    createGroceriesFromData,
    addForMeals,
    undoMealAdd,
    createRecurringGrocery,
    toggleGroceries,
    toggleRecurringGrocery,
    updateGrocery,
    updateRecurringGrocery,
    deleteGroceries,
    clearGroceries,
    deleteRecurringGrocery,
    assignGroceryToStore,
    reorderGroceriesInStore,
    markAllDoneInStore,
    clearDoneInStore,
  };
}
