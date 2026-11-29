import { useQueryClient } from "@tanstack/react-query";

import type { EventName, PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { GroceriesRealtime } from "@norish/shared/contracts/realtime/groceries";

import type { GroceriesData } from "./types";
import { usePlatform } from "../platform";
import { useKeepsCurrent, useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import {
  applyCreatedGroceriesToCache,
  markGone,
  mergeServerRows,
  removeGoneGroceries,
  upsertServerRows,
} from "./use-groceries-mutations";

type Payload<E extends EventName<GroceriesRealtime>> = PayloadOf<GroceriesRealtime, E>;

export function useGroceriesSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { showError } = usePlatform();
  const listKey = trpc.groceries.list.queryKey();

  useKeepsCurrent([listKey]);

  // A fresh or lagged subscription refetches the list: the one domain these events touch.
  const live = { liveQueryKeys: [listKey] };

  useRealtimeSubscription<Payload<"created">>(trpc.groceries.onCreated, {
    ...live,
    onEvent: (payload) => {
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        // A held row no newer than the server's is the server's: an offline add whose name split.
        return {
          ...prev,
          groceries: applyCreatedGroceriesToCache(prev.groceries, payload.groceries),
        };
      });
    },
  });

  useRealtimeSubscription<Payload<"updated">>(trpc.groceries.onUpdated, {
    ...live,
    onEvent: (payload) => {
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        // An echo older than the cached row is a write this client already went past.
        return { ...prev, groceries: mergeServerRows(prev.groceries, payload.changedGroceries) };
      });
    },
  });

  useRealtimeSubscription<Payload<"deleted">>(trpc.groceries.onDeleted, {
    ...live,
    onEvent: (payload) => removeGoneGroceries(queryClient, listKey, payload.groceryIds),
  });

  useRealtimeSubscription<Payload<"recurringCreated">>(trpc.groceries.onRecurringCreated, {
    ...live,
    onEvent: (payload) => {
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        const { grocery: newGrocery, recurringGrocery: newRecurring } = payload;

        return {
          ...prev,
          groceries: applyCreatedGroceriesToCache(prev.groceries, [newGrocery]),
          recurringGroceries: upsertServerRows(prev.recurringGroceries, [newRecurring]),
        };
      });
    },
  });

  useRealtimeSubscription<Payload<"recurringUpdated">>(trpc.groceries.onRecurringUpdated, {
    ...live,
    onEvent: (payload) => {
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        const { recurringGrocery: updatedRecurring, grocery: updatedGrocery } = payload;

        return {
          ...prev,
          groceries: mergeServerRows(prev.groceries, [updatedGrocery]),
          recurringGroceries: mergeServerRows(prev.recurringGroceries, [updatedRecurring]),
        };
      });
    },
  });

  // Only the recurring definition is removed here. When linked groceries are
  // deleted along with it, the server emits a separate "deleted" event; when
  // the recurring is merely detached, the groceries live on and arrive via
  // "updated" with recurringGroceryId cleared.
  useRealtimeSubscription<Payload<"recurringDeleted">>(trpc.groceries.onRecurringDeleted, {
    ...live,
    onEvent: (payload) => {
      markGone([payload.recurringGroceryId]);
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        return {
          ...prev,
          recurringGroceries: prev.recurringGroceries.filter(
            (r) => r.id !== payload.recurringGroceryId
          ),
        };
      });
    },
  });

  // A write of this member that failed outside the app, such as through the API (scope `user`).
  useRealtimeSubscription<Payload<"failed">>(trpc.groceries.onFailed, {
    ...live,
    onEvent: (payload) => {
      showError(payload.reason, "groceries-subscription:onFailed");
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });

  // A version-guarded write lost a race and was dropped. Silently refetch so
  // any optimistic state converges to the DB — no error toast.
  useRealtimeSubscription<Payload<"stale">>(trpc.groceries.onStale, {
    ...live,
    onEvent: () => {
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}
