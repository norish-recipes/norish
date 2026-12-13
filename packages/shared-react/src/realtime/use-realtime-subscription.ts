/**
 * The one client subscription idiom.
 *
 * `useRealtimeSubscription(procedure, handlers)` subscribes to one realtime
 * procedure and hands every event to a typed `(payload, meta)` handler. The
 * transport's own frames never reach it: the Cursor Mark that opens every
 * subscription is skipped, and `lastEventId` is resent by tRPC's WebSocket
 * link on reconnect without this hook knowing.
 *
 * Every fresh subscription (a mount, `enabled` turning true, the reset after
 * `REALTIME_LAGGED`) carries no cursor, so a change made before the server
 * registered it reaches neither the subscription nor a read taken earlier.
 * The server registers the listener before it sends the first Cursor Mark, so
 * the hook rereads `liveQueryKeys` then. Anything that is neither a Cursor Mark
 * nor an envelope is a programming error.
 */

import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { useState } from "react";
import { CancelledError, partialMatchKey, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useSubscription } from "@trpc/tanstack-react-query";

import type { RealtimeEventMeta } from "@norish/shared/contracts/realtime/envelope";
import {
  assertEventEnvelope,
  isCursorMark,
  REALTIME_LAGGED,
} from "@norish/shared/contracts/realtime/envelope";

import { queuedWritesOf } from "../offline/queued-writes";

/** The server ended the subscription because it could not continue in order. */
export function isRealtimeLagged(err: unknown): boolean {
  return err instanceof TRPCClientError && err.message === REALTIME_LAGGED;
}

/**
 * A subscription procedure as `useTRPC()` decorates it, reduced to the one
 * call this hook makes. The router's own types satisfy it structurally.
 */
interface RealtimeSubscriptionProcedure {
  subscriptionOptions(
    input: undefined,
    opts: {
      enabled?: boolean;
      onData: (data: unknown) => void;
      onError: (err: unknown) => void;
    }
  ): unknown;
}

export interface RealtimeSubscriptionHandlers<P> {
  /** Every event of the procedure, validated server-side against its catalogue schema. */
  onEvent: (payload: P, meta: RealtimeEventMeta) => void;
  /** Every read `onEvent` patches or invalidates: reread once each fresh subscription is live. */
  liveQueryKeys?: QueryKey[];
  enabled?: boolean;
}

/**
 * What tRPC hands `onData` for a `tracked()` subscription: the cursor beside
 * the item. The link keeps the id; the item is what the server yielded.
 */
interface TrackedItem {
  id: string;
  data: unknown;
}

function isTrackedItem(data: unknown): data is TrackedItem {
  return (
    data !== null &&
    typeof data === "object" &&
    typeof (data as { id?: unknown }).id === "string" &&
    "data" in data
  );
}

/** Per QueryClient: the reads due in the current window. */
const dueByClient = new WeakMap<QueryClient, QueryKey[]>();

/**
 * Reads due within one window are invalidated together, so each matching query refetches once.
 * ponytail: a fixed 50 ms window, so marks spread wider refetch once per window; flush once
 * every open subscribe has its mark if that shows up as duplicate refetches.
 */
export const LIVE_WINDOW_MS = 50;

/** Rereads `queryKeys` with every other reread due in this window, each matching query once. */
export function rereadInWindow(queryClient: QueryClient, queryKeys: QueryKey[]): void {
  const due = dueByClient.get(queryClient);

  if (queryKeys.length === 0) return;
  if (due) {
    due.push(...queryKeys);

    return;
  }
  dueByClient.set(queryClient, [...queryKeys]);
  setTimeout(() => {
    const flushed = dueByClient.get(queryClient) ?? [];

    dueByClient.delete(queryClient);
    const isDue = (query: Query) => flushed.some((key) => partialMatchKey(query.queryKey, key));

    rereadOnceWritesSettle(queryClient, isDue);
  }, LIVE_WINDOW_MS);
}

/**
 * Rereads the matching reads once no write is live or Queued, after any matching read in flight
 * settles.
 */
export function rereadOnceWritesSettle(
  queryClient: QueryClient,
  predicate: (query: Query) => boolean
): void {
  const inFlight = queryClient.getQueryCache().findAll({ predicate, fetchStatus: "fetching" });

  // A fetch in flight may predate the reason, and its success clears an invalidation made now:
  // each waits for its own, so one that never settles (paused offline) holds back no other.
  for (const query of inFlight) {
    const again = () => invalidateOnceWritesSettle(queryClient, (held) => held === query);

    void query.promise?.then(again, again);
  }
  invalidateOnceWritesSettle(
    queryClient,
    (query) => predicate(query) && query.state.fetchStatus !== "fetching"
  );
}

/**
 * Invalidates the matching reads once no write is live or Queued. A write's `cancelQueries`
 * reverts a read to its fetch-start state and nothing refetches it, so a reverted one goes again.
 */
function invalidateOnceWritesSettle(
  queryClient: QueryClient,
  predicate: (query: Query) => boolean
): void {
  onceWritesSettle(queryClient, () => {
    const due = queryClient.getQueryCache().findAll({ predicate });
    // A next-page fetch keeps the other pages as they were: replace it, never join it.
    const cancelRefetch = due.some((query) => query.state.fetchMeta?.fetchMore);
    const watch = (query: Query, promise = query.promise) =>
      void promise?.catch((error: unknown) => {
        if (!(error instanceof CancelledError)) return;
        if (error.revert) invalidateOnceWritesSettle(queryClient, (held) => held === query);
        // A silent cancel hands the read to a newer fetch, whose outcome counts instead.
        else if (query.promise !== promise) watch(query);
      });

    void queryClient.invalidateQueries({ predicate }, { cancelRefetch });
    due.forEach((query) => watch(query));
  });
}

/**
 * Runs `run` once no write is live or Queued, telling it whether it waited. A Queued write has
 * failed its mutation, so the Outbox is asked too; a Parked one has given up and holds nothing.
 */
export function onceWritesSettle(queryClient: QueryClient, run: (waited: boolean) => void): void {
  const queued = queuedWritesOf(queryClient);
  let asked = 0;
  const ask = async () => {
    const turn = ++asked;

    if (queryClient.isMutating() > 0) return;
    // An Outbox that can't be read holds nothing back: it takes no write either.
    if (queued && (await queued.any().catch(() => false))) return;
    // Only the last ask counts: a write may have started, or been Queued, since this one read.
    if (turn !== asked || queryClient.isMutating() > 0) return;
    stops.forEach((stop) => stop());
    run(turn > 1);
  };
  const stops = [
    queryClient.getMutationCache().subscribe(() => void ask()),
    queued?.subscribe(() => void ask()) ?? (() => undefined),
  ];

  void ask();
}

/**
 * A fresh subscription's reread: armed by its subscribe, taken by its first Cursor Mark.
 * Not a ref: the React Compiler skips a hook that reads one in callbacks `subscriptionOptions` gets.
 */
function createLiveLatch() {
  let pending = false;

  return {
    arm: () => {
      pending = true;
    },
    take: () => {
      const wasPending = pending;

      pending = false;

      return wasPending;
    },
  };
}

export function useRealtimeSubscription<P>(
  procedure: RealtimeSubscriptionProcedure,
  handlers: RealtimeSubscriptionHandlers<P>
) {
  const queryClient = useQueryClient();
  const [liveLatch] = useState(createLiveLatch);

  // tRPC reads `"enabled" in opts`, not its value: a key that is present but
  // undefined disables the subscription. Only a stated choice is passed on.
  const options = procedure.subscriptionOptions(undefined, {
    ...(handlers.enabled === undefined ? {} : { enabled: handlers.enabled }),
    onData: (data) => {
      if (!isTrackedItem(data)) {
        throw new TypeError("Expected a tracked realtime item");
      }

      const item = data.data;

      // A Cursor Mark carries no event: the transport tracks it, handlers never
      // see it. It does say the subscription is live, which the reread waits for.
      if (isCursorMark(item)) {
        if (liveLatch.take()) rereadInWindow(queryClient, handlers.liveQueryKeys ?? []);

        return;
      }

      assertEventEnvelope<P>(item);
      handlers.onEvent(item.payload, item.meta);

      // A read in flight may predate this event and land over what onEvent wrote: reread it after.
      const liveKeys = handlers.liveQueryKeys ?? [];
      const inFlight = queryClient.getQueryCache().findAll({
        fetchStatus: "fetching",
        predicate: (query) => liveKeys.some((key) => partialMatchKey(query.queryKey, key)),
      });

      if (inFlight.length > 0) {
        rereadOnceWritesSettle(queryClient, (query) => inFlight.includes(query));
      }
    },
    onError: (err) => {
      if (!isRealtimeLagged(err)) return;

      // A fresh subscription, no cursor; the reread follows its Cursor Mark.
      subscription.reset();
    },
  }) as Parameters<typeof useSubscription>[0];

  // The one cast of the idiom, above: `subscriptionOptions` is typed by the router's
  // output, which the structural procedure type deliberately leaves open.
  const subscription = useSubscription({
    ...options,
    // A reconnect resends on the same subscribe; only a new subscribe is fresh.
    subscribe: (observer) => {
      liveLatch.arm();

      return options.subscribe(observer);
    },
  });

  return subscription;
}
