import type { Query } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { PlannedItemFromQuery, RecipeDashboardDTO, Slot } from "@norish/shared/contracts";
import type { PlannedItemWithRecipePayload } from "@norish/shared/contracts/zod";
import type { CalendarRange } from "@norish/shared/lib/helpers";
import { plannedItemEditTarget } from "@norish/shared/contracts/zod";
import { createClientLogger } from "@norish/shared/lib/logger";
import { createClientId } from "@norish/shared/lib/operation-helpers";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { CachedCalendarRange, CalendarMutationsResult } from "./types";
import {
  markHousehold,
  mayRestore,
  shouldPreserveOptimisticUpdate,
} from "../offline/optimistic-updates";
import { toastFailure, usePlatform } from "../platform/platform";
import { normalizePermissionsData, selectEntryRights } from "../reader/permission-selectors";
import { rereadOnceWritesSettle } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import { moveItemInRange, moveTargetIndex, upsertItemInRange } from "./calendar-cache-merge";
import { createdItems, useCalendarCacheHelpers } from "./use-calendar-cache";

/** What a plan shows of its recipe, as a cached recipe list page holds it. */
type ListedRecipe = Pick<RecipeDashboardDTO, "id" | "name" | "image" | "servings" | "calories">;

const log = createClientLogger("CalendarMutations");

type RangeUpdate = (items: PlannedItemFromQuery[], range: CalendarRange) => PlannedItemFromQuery[];

/** Plans and edits land in every cached `calendar.listItems` range, whichever screen shows it. */
export function useCalendarMutations(): CalendarMutationsResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { session, showError, toast } = usePlatform();
  const {
    cachedRanges,
    ownRanges,
    writeRange,
    upsertItemAcrossRanges,
    removeItemAcrossRanges,
    rereadAllRanges,
    rereadSharedRanges,
  } = useCalendarCacheHelpers();
  // What the Reader may write, as the server last said; until it has, nothing.
  const access = () =>
    normalizePermissionsData(queryClient.getQueryData(trpc.permissions.get.queryKey()));

  // Synchronous, so a second write in the same tick reads this one; a manual write
  // during a cancelled read becomes the state that read reverts to.
  const writeAcrossRanges = (update: RangeUpdate) => {
    const held = ownRanges();
    const cancelled: Query[] = [];

    for (const { key, range, items } of held) {
      const query = queryClient.getQueryCache().find({ queryKey: key, exact: true });

      if (query?.state.fetchStatus === "fetching") cancelled.push(query);
      void queryClient.cancelQueries({ queryKey: key, exact: true });
      writeRange(key, update(items, range));
    }
    // Nothing else runs a cancelled read again, and the write left its range fresh.
    if (cancelled.length > 0) {
      rereadOnceWritesSettle(queryClient, (query) => cancelled.includes(query));
    }

    return { held, ...markHousehold(queryClient) };
  };

  const rollBack = (
    error: unknown,
    _variables: unknown,
    context: ({ held: CachedCalendarRange[] } & HouseholdMark) | undefined
  ) => {
    // Queued: keep the optimistic write; the Outbox will Replay it.
    if (shouldPreserveOptimisticUpdate(error)) return;

    if (mayRestore(queryClient, context)) {
      for (const { key, items } of context?.held ?? []) writeRange(key, items);
    }
    // The snapshots can predate a later write or event; reread so each range converges.
    rereadAllRanges();
    log.error({ error }, "Failed to save calendar change");
    toastFailure(toast, error, () =>
      showError("The calendar change was not saved. Please try again.", "calendar-mutations")
    );
  };

  // A move or edit answers with its item, new version included: the echo is the fast path (ADR-0011).
  // No item (stale, no-op, failed): the optimistic version was never earned, so reread.
  const placeAnswer = (
    result: { item?: PlannedItemWithRecipePayload },
    _variables: unknown,
    context: HouseholdMark | undefined
  ) => {
    if (!result.item) rereadAllRanges();
    else if (mayRestore(queryClient, context)) upsertItemAcrossRanges(result.item);
  };

  // A just-planned meal stands in only while no read range covers its day: one that does, and
  // lacks it, says it is gone.
  const unreadCreated = (itemId: string) => {
    const item = createdItems(queryClient).get(itemId);
    const read = ownRanges().some(
      ({ key, range }) =>
        item &&
        range.startISO <= item.date &&
        item.date <= range.endISO &&
        queryClient.getQueryState(key)?.dataUpdatedAt !== 0
    );

    return read ? undefined : item;
  };

  // The newest copy in any plan's range: one left behind (narrower, or after a reconnect) can hold
  // an older one.
  const findItem = (itemId: string) =>
    cachedRanges()
      .flatMap(({ items }) => items)
      .filter((item) => item.id === itemId)
      .reduce<PlannedItemFromQuery | undefined>(
        (newest, item) => (newest && newest.version >= item.version ? newest : item),
        undefined
      ) ?? unreadCreated(itemId);

  // One plan write at a time: each is its own request, and two can reach the server in either
  // order, so the second waits for the first's answer.
  const planWrites = { id: "calendar-plan-writes" };

  // A planned recipe's name and photo as the cached recipe lists or its page hold them.
  const cachedRecipe = (recipeId: string) => {
    const listed = queryClient
      .getQueriesData<{ pages?: { recipes: ListedRecipe[] }[] }>({
        queryKey: trpc.recipes.list.pathKey(),
      })
      .flatMap(([, data]) => data?.pages?.flatMap((page) => page.recipes) ?? [])
      .find((recipe) => recipe.id === recipeId);
    const page = queryClient.getQueryData(trpc.recipes.get.queryKey({ id: recipeId }));

    return {
      recipeName: listed?.name ?? page?.name ?? null,
      recipeImage: listed?.image ?? page?.images[0]?.image ?? null,
      servings: listed?.servings ?? page?.servings ?? null,
      calories: listed?.calories ?? page?.calories ?? null,
    };
  };

  const { mutate: mutateCreate } = useMutation(
    trpc.calendar.createItem.mutationOptions({
      // Shown at once, last in its slot, under the id the client minted; the answer and the
      // created echo replace it by that id (ADR-0011).
      onMutate: ({ id, date, slot, itemType, recipeId, title, servings }) => {
        const recipe = recipeId ? cachedRecipe(recipeId) : null;
        const userId = session.user?.id ?? "";
        const { householdId } = access();
        const item: PlannedItemFromQuery | undefined =
          id && householdId
            ? {
                id,
                householdId,
                joinedHouseholdId: null,
                userId,
                date,
                slot,
                sortOrder: 0,
                itemType,
                recipeId: recipeId ?? null,
                title: title ?? null,
                version: 1,
                recipeName: recipe?.recipeName ?? null,
                recipeImage: recipe?.recipeImage ?? null,
                servings: servings ?? recipe?.servings ?? null,
                recipeServings: recipe?.servings ?? null,
                calories: recipe?.calories ?? null,
              }
            : undefined;

        if (item) createdItems(queryClient).set(item.id, item);

        return writeAcrossRanges((items, range) =>
          item
            ? upsertItemInRange(
                items,
                { ...item, sortOrder: moveTargetIndex(items, item, date, slot) },
                range
              )
            : items
        );
      },
      onSuccess: (result, _variables, context) => {
        if (result.item && mayRestore(queryClient, context)) upsertItemAcrossRanges(result.item);
      },
      onError: (error, variables, context) => {
        if (!shouldPreserveOptimisticUpdate(error)) {
          createdItems(queryClient).delete(variables.id ?? "");
        }
        rollBack(error, variables, context);
      },
      // A move or edit of the new plan waits for it to be stored.
      scope: planWrites,
    })
  );

  const { mutate: mutateDelete } = useMutation(
    trpc.calendar.deleteItem.mutationOptions({
      // The shared entry a joined one stood for shows again once the delete settles.
      onMutate: ({ itemId }) => {
        const joined = findItem(itemId)?.joinedHouseholdId;

        if (joined) rereadSharedRanges(joined);
        createdItems(queryClient).delete(itemId);

        return writeAcrossRanges((items) => items.filter((item) => item.id !== itemId));
      },
      // Stale: the server kept the plan. Otherwise remove it again, over an earlier
      // move's answer or echo that put it back after the optimistic delete (ADR-0011).
      onSuccess: (result, { itemId }) => {
        if (result.stale) rereadAllRanges();
        else removeItemAcrossRanges(itemId);
      },
      onError: rollBack,
      scope: planWrites,
    })
  );

  // One edit as every range shows it: new text in place, or the item moved carrying it; no
  // index puts it last, as each range knows the slot (the server finds the real end).
  const applyEdit = (
    found: PlannedItemFromQuery | undefined,
    {
      title,
      servings,
      move,
    }: { title?: string; servings?: number; move?: { date: string; slot: Slot; index?: number } }
  ) => {
    const mine = createdItems(queryClient);

    if (found && mine.has(found.id)) {
      mine.set(found.id, {
        ...found,
        title: title ?? found.title,
        servings: servings ?? found.servings,
        date: move?.date ?? found.date,
        slot: move?.slot ?? found.slot,
        version: found.version + 1,
      });
    }

    return writeAcrossRanges((items, range) => {
      if (!found) return items;
      const written = (item: PlannedItemFromQuery) => ({
        ...item,
        title: title ?? item.title,
        servings: servings ?? item.servings,
      });

      if (!move) {
        return items.map((item) =>
          item.id === found.id
            ? { ...written(item), version: item.version + 1, updatedAt: new Date() }
            : item
        );
      }
      const edited = written(found);
      const sortOrder = move.index ?? moveTargetIndex(items, edited, move.date, move.slot);

      return moveItemInRange(items, edited, { date: move.date, slot: move.slot, sortOrder }, range);
    });
  };

  const { mutate: mutateMove } = useMutation(
    trpc.calendar.moveItem.mutationOptions({
      onMutate: ({ itemId, targetDate, targetSlot, targetIndex }) =>
        applyEdit(findItem(itemId), {
          move: { date: targetDate, slot: targetSlot, index: targetIndex },
        }),
      onSuccess: placeAnswer,
      onError: rollBack,
      scope: planWrites,
    })
  );

  // One write for a whole edit: a new day or slot lands last there, carrying what else changed.
  const { mutate: mutateEdit } = useMutation(
    trpc.calendar.editItem.mutationOptions({
      onMutate: ({ itemId, title, date, slot, servings }) => {
        const found = findItem(itemId);

        return applyEdit(found, {
          title,
          servings,
          move: found && plannedItemEditTarget(found, { date, slot }),
        });
      },
      onSuccess: placeAnswer,
      onError: rollBack,
      scope: planWrites,
    })
  );

  const versionOf = (itemId: string) => findItem(itemId)?.version ?? 1;
  // A write the rights answer refuses (unknown, not cached, another plan's) is never sent or shown.
  const mayChange = (itemId: string) => {
    const found = findItem(itemId);

    return found !== undefined && selectEntryRights(access(), found.householdId).canChange;
  };
  const mayPlan = () => access().householdId !== null;

  return {
    planRecipe: (date, slot, recipeId, servings) => {
      if (!mayPlan()) return;
      // Client-minted id, honoured on insert (ADR-0003).
      const id = createClientId();

      mutateCreate({ id, date, slot, itemType: "recipe", recipeId, servings });

      return id;
    },
    planNote: (date, slot, title) => {
      if (mayPlan()) mutateCreate({ id: createClientId(), date, slot, itemType: "note", title });
    },
    deleteItem: (itemId) => {
      if (mayChange(itemId)) mutateDelete({ itemId, version: versionOf(itemId) });
    },
    moveItem: (itemId: string, targetDate: string, targetSlot: Slot, targetIndex?: number) => {
      if (!mayChange(itemId)) return;
      mutateMove({ itemId, version: versionOf(itemId), targetDate, targetSlot, targetIndex });
    },
    saveItem: (itemId, changes) => {
      if (mayChange(itemId)) mutateEdit({ itemId, version: versionOf(itemId), ...changes });
    },
  };
}
