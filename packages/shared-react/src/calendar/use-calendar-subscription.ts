import { useQueryClient } from "@tanstack/react-query";

import type { CalendarRealtime } from "@norish/shared/contracts/realtime/calendar";
import type { EventName, PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { RecipesRealtime } from "@norish/shared/contracts/realtime/recipes";

import { rereadPlanOnlyRecipes } from "../reader/forget-unviewable";
import { useRealtimeSubscription } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import { useCalendarCacheHelpers } from "./use-calendar-cache";

type Payload<E extends EventName<CalendarRealtime>> = PayloadOf<CalendarRealtime, E>;

export function useCalendarSubscription() {
  const trpc = useTRPC();
  const {
    upsertItemAcrossRanges,
    removeItemAcrossRanges,
    applyMoveEchoAcrossRanges,
    rereadAllRanges,
  } = useCalendarCacheHelpers();

  // Every cached range: the item events merge into each, an edited recipe rereads each.
  const live = { liveQueryKeys: [trpc.calendar.listItems.pathKey()] };

  // Each event merges by id into every cached range, mounted or not, so a range served
  // later without a refetch is current and a repeat (or the actor's own result) is a no-op.
  useRealtimeSubscription<Payload<"itemCreated">>(trpc.calendar.onItemCreated, {
    ...live,
    onEvent: (payload) => {
      upsertItemAcrossRanges(payload.item);
    },
  });

  useRealtimeSubscription<Payload<"itemDeleted">>(trpc.calendar.onItemDeleted, {
    ...live,
    onEvent: (payload) => {
      removeItemAcrossRanges(payload.itemId);
    },
  });

  useRealtimeSubscription<Payload<"itemMoved">>(trpc.calendar.onItemMoved, {
    ...live,
    onEvent: (payload) => {
      applyMoveEchoAcrossRanges(payload);
    },
  });

  useRealtimeSubscription<Payload<"itemUpdated">>(trpc.calendar.onItemUpdated, {
    ...live,
    onEvent: (payload) => {
      upsertItemAcrossRanges(payload.item);
    },
  });

  // A planned recipe shows its recipe's name and image in every cached range; an
  // enrichment changes neither.
  useRealtimeSubscription<PayloadOf<RecipesRealtime, "updated">>(trpc.recipes.onUpdated, {
    ...live,
    onEvent: ({ source }) => {
      if (source === "enrichment") return;
      rereadAllRanges();
    },
  });
}

/** A plan shared with the household changed: its ranges are reread, and the recipes seen only
 * through it, one of whose entries may be gone. The shell mounts it once, as an open page hears it. */
export function useSharedPlanSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { rereadSharedRanges } = useCalendarCacheHelpers();

  useRealtimeSubscription<Payload<"sharedPlanChanged">>(trpc.calendar.onSharedPlanChanged, {
    liveQueryKeys: [trpc.calendar.listItems.pathKey()],
    onEvent: ({ householdId }) => {
      rereadSharedRanges(householdId);
      rereadPlanOnlyRecipes(queryClient, trpc, householdId);
    },
  });
}
