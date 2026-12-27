import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { partialMatchKey, useQueryClient } from "@tanstack/react-query";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import type { CalendarRealtime } from "@norish/shared/contracts/realtime/calendar";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { PlannedItemWithRecipePayload } from "@norish/shared/contracts/zod";
import { planHouseholds } from "@norish/shared/lib/shared-plan";

import type { CachedCalendarRange, CalendarCacheHelpers } from "./types";
import { setKeepingReread } from "../offline/write-over-read";
import { rereadOnceWritesSettle } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import {
  applyMoveEchoInRange,
  calendarInputOfQueryKey,
  upsertItemInRange,
} from "./calendar-cache-merge";

const created = new WeakMap<QueryClient, Map<string, PlannedItemFromQuery>>();

/** The meals this app planned, kept for a day no range has read; a removed one is forgotten. */
export function createdItems(queryClient: QueryClient) {
  const items = created.get(queryClient) ?? new Map<string, PlannedItemFromQuery>();

  created.set(queryClient, items);

  return items;
}

/** Every cached `calendar.listItems` range, mounted or not; a range with no data yet reads the server. */
export function useCalendarCacheHelpers(): CalendarCacheHelpers {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const listKey = trpc.calendar.listItems.queryKey();

  const cachedRanges = (): CachedCalendarRange[] =>
    queryClient
      .getQueriesData<PlannedItemFromQuery[]>({ queryKey: listKey })
      .flatMap(([key, items]) => {
        const input = calendarInputOfQueryKey(key);

        return input && items ? [{ key, ...input, items }] : [];
      });
  // The household's own writes and echoes land in the ranges of a plan holding its entries.
  const ownRanges = () => cachedRanges().filter(({ plan }) => planHouseholds(plan, []).own);

  // A never-read range keeps `dataUpdatedAt` 0, so it stays unread.
  const writeRange = (key: QueryKey, items: PlannedItemFromQuery[]) =>
    setKeepingReread(
      queryClient,
      key,
      items,
      queryClient.getQueryState(key)?.dataUpdatedAt === 0 ? 0 : undefined
    );

  // A layered read leaves out the shared entry an own one stands for: a join that changes rereads it.
  const rereadOnJoinChange = (itemId: string, joined: string | null) => {
    const cached = ownRanges()
      .flatMap(({ items }) => items)
      .find((item) => item.id === itemId);
    const before = cached?.joinedHouseholdId ?? null;

    if (before === joined) return;
    for (const householdId of [before, joined]) if (householdId) rereadSharedRanges(householdId);
  };

  const keepCreated = (item: PlannedItemWithRecipePayload) => {
    const mine = createdItems(queryClient);

    if (mine.has(item.id)) mine.set(item.id, item);
  };

  const upsertItemAcrossRanges = (item: PlannedItemWithRecipePayload) => {
    keepCreated(item);
    rereadOnJoinChange(item.id, item.joinedHouseholdId);
    for (const { key, range, items } of ownRanges()) {
      writeRange(key, upsertItemInRange(items, item, range));
    }
  };

  const removeItemAcrossRanges = (itemId: string) => {
    createdItems(queryClient).delete(itemId);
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
    keepCreated(payload.item);
    for (const { key, range, items } of ownRanges()) {
      writeRange(key, applyMoveEchoInRange(items, payload, range));
    }
  };

  const rereadAllRanges = () => {
    rereadOnceWritesSettle(queryClient, (query) => partialMatchKey(query.queryKey, listKey));
  };

  const rereadSharedRanges = (householdId: string) => {
    rereadOnceWritesSettle(queryClient, (query) => {
      const plan = calendarInputOfQueryKey(query.queryKey)?.plan;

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
