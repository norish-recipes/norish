import type { QueryClient } from "@tanstack/react-query";
import { partialMatchKey } from "@tanstack/react-query";

import { isQueuedOutboxSignal } from "@norish/shared/lib/trpc-errors";

import { currentHousehold, householdQueryKey } from "./household";

export function shouldPreserveOptimisticUpdate(error: unknown): boolean {
  // Preserve only on the Queued signal: backend unreachable AND the Outbox
  // write actually persisted (a marked admission failure rolls back, ADR-0009).
  return isQueuedOutboxSignal(error);
}

/** The household before it is read, shared by every mark made meanwhile: its first read names it. */
type UnreadHousehold = { id: string | null };
const unreadHouseholds = new WeakMap<QueryClient, UnreadHousehold>();

/** Kept beside an optimistic write's snapshot: the household it was taken in. */
export type HouseholdMark = { readonly household: string | UnreadHousehold };

function unreadHousehold(queryClient: QueryClient): UnreadHousehold {
  const waiting = unreadHouseholds.get(queryClient);

  if (waiting) return waiting;
  const unread: UnreadHousehold = { id: null };
  const stop = queryClient.getQueryCache().subscribe(({ type, query }) => {
    if (!partialMatchKey(query.queryKey, householdQueryKey())) return;
    const id = currentHousehold(queryClient);

    // A sign-out drops the reads: what was made before it is not the next account's.
    if (id === null && type !== "removed") return;
    unread.id = id;
    unreadHouseholds.delete(queryClient);
    stop();
  });

  unreadHouseholds.set(queryClient, unread);

  return unread;
}

export const markHousehold = (queryClient: QueryClient): HouseholdMark => ({
  household: currentHousehold(queryClient) ?? unreadHousehold(queryClient),
});

/** A snapshot or answer from before a change of household would put the former household's
 * rows into the new one's reads. The household's first read is no change. */
export function mayRestore<T extends HouseholdMark>(
  queryClient: QueryClient,
  mark: T | undefined
): mark is T {
  if (!mark) return false;
  const now = currentHousehold(queryClient);
  const { household } = mark;

  if (typeof household === "string") return household === now;

  return now === null ? household === unreadHouseholds.get(queryClient) : household.id === now;
}

/**
 * Build an `onError` handler for imperative-optimistic hooks (the ones whose
 * rollback is a refetch): it calls `invalidate` only when the failed mutation
 * was *not* Queued for offline Replay. On the backend-unreachable signal the
 * optimistic update is kept — the mutation is safely in the Outbox, so
 * refetching would just erase the tentatively applied change.
 */
export function invalidateUnlessPreserved(invalidate: () => void): (error: unknown) => void {
  return (error: unknown) => {
    if (!shouldPreserveOptimisticUpdate(error)) {
      invalidate();
    }
  };
}
