import type { QueryKey } from "@tanstack/react-query";
import { partialMatchKey, useQueryClient } from "@tanstack/react-query";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import type { CalendarRealtime } from "@norish/shared/contracts/realtime/calendar";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { PlannedItemWithRecipePayload } from "@norish/shared/contracts/zod";
import { planHouseholds } from "@norish/shared/lib/shared-plan";

import type { CachedCalendarRange, CalendarCacheHelpers } from "./types";
import { rereadOnceWritesSettle } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import {
  applyMoveEchoInRange,
  calendarPlanOfQueryKey,
  calendarRangeOfQueryKey,
  upsertItemInRange,
} from "./calendar-cache-merge";

/** Every cached `calendar.listItems` range, mounted or not; a range with no data yet reads the server. */
export function useCalendarCacheHelpers(): CalendarCacheHelpers {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const listKey = trpc.calendar.listItems.queryKey();

  const cachedRanges = (): CachedCalendarRange[] =>
    queryClient
      .getQueriesData<PlannedItemFromQuery[]>({ queryKey: listKey })
      .flatMap(([key, items]) => {
        const range = calendarRangeOfQueryKey(key);

        return range && items ? [{ key, range, plan: calendarPlanOfQueryKey(key), items }] : [];
      });
  // The household's own writes and echoes land in the ranges of a plan holding its entries.
  const ownRanges = () => cachedRanges().filter(({ plan }) => planHouseholds(plan, []).own);

  // `setQueryData` clears `isInvalidated`, so flag it again without refetching, or an unshown range
  // would mount without a read; a never-read range keeps `dataUpdatedAt` 0, so it stays unread.
  const writeRange = (key: QueryKey, items: PlannedItemFromQuery[]) => {
    const state = queryClient.getQueryState(key);
    const wasInvalidated = state?.isInvalidated;

    queryClient.setQueryData<PlannedItemFromQuery[]>(
      key,
      items,
      state?.dataUpdatedAt === 0 ? { updatedAt: 0 } : undefined
    );
    if (wasInvalidated) {
      void queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: "none" });
    }
  };

  // A layered read leaves out the shared entry an own one stands for: a join that changes rereads it.
  const rereadOnJoinChange = (itemId: string, joined: string | null) => {
    const cached = ownRanges()
      .flatMap(({ items }) => items)
      .find((item) => item.id === itemId);
    const before = cached?.joinedHouseholdId ?? null;

    if (before === joined) return;
    for (const householdId of [before, joined]) if (householdId) rereadSharedRanges(householdId);
  };

  const upsertItemAcrossRanges = (item: PlannedItemWithRecipePayload) => {
    rereadOnJoinChange(item.id, item.joinedHouseholdId);
    for (const { key, range, items } of ownRanges()) {
      writeRange(key, upsertItemInRange(items, item, range));
    }
  };

  const removeItemAcrossRanges = (itemId: string) => {
    rereadOnJoinChange(itemId, null);
    for (const { key, items } of ownRanges()) {
      writeRange(
        key,
        items.filter((item) => item.id !== itemId)
      );
    }
  };

  const applyMoveEchoAcrossRanges = (payload: PayloadOf<CalendarRealtime, "itemMoved">) => {
    rereadOnJoinChange(payload.item.id, payload.item.joinedHouseholdId);
    for (const { key, range, items } of ownRanges()) {
      writeRange(key, applyMoveEchoInRange(items, payload, range));
    }
  };

  const rereadAllRanges = () => {
    rereadOnceWritesSettle(queryClient, (query) => partialMatchKey(query.queryKey, listKey));
  };

  const rereadSharedRanges = (householdId: string) => {
    rereadOnceWritesSettle(queryClient, (query) => {
      const plan = calendarPlanOfQueryKey(query.queryKey);

      return (
        partialMatchKey(query.queryKey, listKey) &&
        planHouseholds(plan, [householdId]).shared.includes(householdId)
      );
    });
  };

  return {
    cachedRanges,
    ownRanges,
    rereadSharedRanges,
    writeRange,
    upsertItemAcrossRanges,
    removeItemAcrossRanges,
    applyMoveEchoAcrossRanges,
    rereadAllRanges,
  };
}
