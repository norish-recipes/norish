import type { QueryClient } from "@tanstack/react-query";

import { isQueuedOutboxSignal } from "@norish/shared/lib/trpc-errors";

import { currentHousehold } from "./household";

export function shouldPreserveOptimisticUpdate(error: unknown): boolean {
  // Preserve only on the Queued signal: backend unreachable AND the Outbox
  // write actually persisted (a marked admission failure rolls back, ADR-0009).
  return isQueuedOutboxSignal(error);
}

/** Kept beside an optimistic write's snapshot: the household it was taken in. */
export type HouseholdMark = { readonly household: string | null };

export const markHousehold = (queryClient: QueryClient): HouseholdMark => ({
  household: currentHousehold(queryClient),
});

/** A snapshot or answer from before a change of household would put the former household's
 * rows into the new one's reads. */
export function mayRestore<T extends HouseholdMark>(
  queryClient: QueryClient,
  mark: T | undefined
): mark is T {
  return !!mark && mark.household === currentHousehold(queryClient);
}

/** What a member typed or picked, in the household they are in now; null once that is another one.
 * Their own text, not a household's rows, so its first read is no change. Whoever holds the draft
 * keeps what this returns, which names the household from then on. */
export function draftHere<T extends HouseholdMark>(
  household: string | null,
  draft: T | null | undefined
): T | null {
  if (!draft || draft.household === household) return draft ?? null;

  return draft.household === null ? { ...draft, household } : null;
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
