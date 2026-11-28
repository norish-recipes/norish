import { useQueryClient } from "@tanstack/react-query";

import type { GroceryDto } from "@norish/shared/contracts";
import type { EventName, PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { GroceriesRealtime } from "@norish/shared/contracts/realtime/groceries";
import { foldName } from "@norish/shared/lib/fold-name";

import type { GroceriesData } from "./types";
import { usePlatform } from "../platform";
import { useKeepsCurrent, useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import {
  applyCreatedGroceriesToCache,
  mergeGroceries,
  removeGoneGroceries,
} from "./use-groceries-mutations";

type Payload<E extends EventName<GroceriesRealtime>> = PayloadOf<GroceriesRealtime, E>;

export function useGroceriesSubscription() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { showError } = usePlatform();
  const listKey = trpc.groceries.list.queryKey();
  const namesKey = trpc.groceries.names.queryKey();

  useKeepsCurrent([listKey, namesKey]);

  // A fresh or lagged subscription refetches the list and the names drawn from it.
  const live = { liveQueryKeys: [listKey, namesKey] };
  const invalidateNames = () => void queryClient.invalidateQueries({ queryKey: namesKey });
  // A rename changes the names; a tick or a reorder does not. This member's own edit is already
  // in the list by now, so a name the names do not hold counts as one too.
  const renames = (changed: readonly GroceryDto[]) => {
    const held = queryClient.getQueryData<GroceriesData>(listKey)?.groceries ?? [];
    const known = (queryClient.getQueryData<string[]>(namesKey) ?? []).map(foldName);

    return changed.some(
      (g) =>
        held.find((row) => row.id === g.id)?.name !== g.name || !known.includes(foldName(g.name))
    );
  };

  useRealtimeSubscription<Payload<"created">>(trpc.groceries.onCreated, {
    ...live,
    onEvent: (payload) => {
      invalidateNames();
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        const existing = prev.groceries ?? [];
        const incoming = new Map(payload.groceries.map((g) => [g.id, g]));
        // A held row no newer than the server's is the server's: an offline add whose name split.
        const held = existing.map((g) => {
          const server = incoming.get(g.id);

          return server && server.version >= g.version ? server : g;
        });
        const newGroceries = payload.groceries.filter(
          (g) => !existing.some((eg) => eg.id === g.id)
        );

        if (newGroceries.length === 0 && held.every((g, index) => g === existing[index])) {
          return prev;
        }

        return {
          ...prev,
          groceries: applyCreatedGroceriesToCache(held, newGroceries),
        };
      });
    },
  });

  useRealtimeSubscription<Payload<"updated">>(trpc.groceries.onUpdated, {
    ...live,
    onEvent: (payload) => {
      if (renames(payload.changedGroceries)) invalidateNames();

      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        // An echo older than the cached row is a write this client already went past.
        const cached = new Map(prev.groceries.map((g) => [g.id, g.version]));
        const changed = payload.changedGroceries.filter(
          (g) => g.version >= (cached.get(g.id) ?? g.version)
        );

        return { ...prev, groceries: mergeGroceries(prev.groceries, changed) };
      });
    },
  });

  useRealtimeSubscription<Payload<"deleted">>(trpc.groceries.onDeleted, {
    ...live,
    onEvent: (payload) => {
      invalidateNames();
      removeGoneGroceries(queryClient, listKey, payload.groceryIds);
    },
  });

  useRealtimeSubscription<Payload<"recurringCreated">>(trpc.groceries.onRecurringCreated, {
    ...live,
    onEvent: (payload) => {
      invalidateNames();
      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        const { grocery: newGrocery, recurringGrocery: newRecurring } = payload;

        const groceries = prev.groceries.some((g) => g.id === newGrocery.id)
          ? prev.groceries.map((g) => (g.id === newGrocery.id ? newGrocery : g))
          : applyCreatedGroceriesToCache(prev.groceries, [newGrocery]);

        const recurringGroceries = prev.recurringGroceries.some((r) => r.id === newRecurring.id)
          ? prev.recurringGroceries.map((r) => (r.id === newRecurring.id ? newRecurring : r))
          : [newRecurring, ...prev.recurringGroceries];

        return { ...prev, groceries, recurringGroceries };
      });
    },
  });

  useRealtimeSubscription<Payload<"recurringUpdated">>(trpc.groceries.onRecurringUpdated, {
    ...live,
    onEvent: (payload) => {
      if (renames([payload.grocery])) invalidateNames();

      queryClient.setQueryData<GroceriesData>(listKey, (prev) => {
        if (!prev) return prev;

        const { recurringGrocery: updatedRecurring, grocery: updatedGrocery } = payload;

        return {
          ...prev,
          groceries: prev.groceries.map((g) => (g.id === updatedGrocery.id ? updatedGrocery : g)),
          recurringGroceries: prev.recurringGroceries.map((r) =>
            r.id === updatedRecurring.id ? updatedRecurring : r
          ),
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
