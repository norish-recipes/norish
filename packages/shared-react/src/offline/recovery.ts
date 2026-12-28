/**
 * Recovery is the one convergence boundary for a client's offline runtime.
 *
 * Every trigger shares the same operation: finish the current owner's Replay
 * batch (including bounded transient retries), refetch active server-backed
 * queries without clearing their visible data, then top the Warm Set up. A
 * transport/auth/identity halt leaves the local copy as-is for a later trigger.
 *
 * The read refresh is what a trigger is really asking for, and it is only worth
 * anything when the local copy might have fallen behind. A `startup` recovery
 * runs immediately after the page's own first fetches, so the reads it would
 * refresh are already converged — asking again just fetches the whole page a
 * second time. It therefore skips the refresh unless Replay actually sent
 * something, which is the one case where startup did change server state.
 * A `resync` — coming back online, or a socket that dropped and reconnected —
 * always refreshes, because there the client genuinely may have missed changes.
 * A `queued` recovery follows a mutation admitted to the Outbox while Live:
 * the reads are current and only that write is behind, so it too refreshes
 * only when Replay actually sent something.
 */

import type { LockManagerLike } from "./leader";
import type { OutboxStore } from "./outbox-store";
import type { OutboxEntry } from "./outbox-types";
import type { ReplaySubmit } from "./replay";
import { runWithOutboxLock } from "./leader";
import { runReplayPass } from "./replay";

type SessionVerdict = "match" | "mismatch" | "unverifiable";

/** Whether the live session (its user id, null when it can't be read) still belongs to the owner. */
export function sessionVerdict(liveUserId: string | null, ownerId: string): SessionVerdict {
  if (liveUserId === null) return "unverifiable";

  return liveUserId === ownerId ? "match" : "mismatch";
}

interface RecoveryDependencies {
  store: OutboxStore;
  owner: () => string | null;
  submit: ReplaySubmit;
  verifySession: (ownerId: string) => Promise<SessionVerdict>;
  /** The household the server has the session in, read fresh; null when it can't be read. */
  currentHousehold: () => Promise<string | null>;
  refetchActiveQueries: () => Promise<unknown>;
  topUp: () => Promise<unknown>;
  wait?: (delayMs: number) => Promise<void>;
  /** The cross-context lock, read when a pass starts; none runs the pass directly. */
  locks?: () => LockManagerLike | null;
}

/**
 * Why recovery was asked to run. `startup` means the reads were just fetched by
 * the page itself and `queued` that a write was just admitted while Live, so
 * the reads are current either way; `resync` means they may have fallen behind.
 */
type RecoveryReason = "startup" | "resync" | "queued";

export interface Recovery {
  recover(reason?: RecoveryReason): Promise<void>;
  isSyncing(): boolean;
  subscribe(listener: () => void): () => void;
  /** Told once per run that the server refused writes as stale (Replay's are parked Conflicted). */
  subscribeConflicts(listener: () => void): () => void;
  /** Told once per batch in which a replayed Undo of a clear brought no groceries back. */
  subscribeNothingRestored(listener: () => void): () => void;
  /** A refusal outside Replay (a live save): told now, or with the run under way. */
  reportConflict(): void;
}

const waitFor = (delayMs: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, delayMs);
  });

export function createRecovery({
  store,
  owner,
  submit,
  verifySession,
  currentHousehold,
  refetchActiveQueries,
  topUp,
  wait = waitFor,
  locks = () => null,
}: RecoveryDependencies): Recovery {
  let processing: Promise<void> | null = null;
  let followUpRequested = false;
  let requestedReason: RecoveryReason | null = null;
  const listeners = new Set<() => void>();
  const conflictListeners = new Set<() => void>();
  const nothingRestoredListeners = new Set<() => void>();
  // A refusal reported while a batch replays waits for it; a run tells once.
  let replaying = false;
  let heldConflict = false;
  let runTold = false;

  function tellConflicts(): void {
    for (const listener of conflictListeners) listener();
  }

  /** Coalesced triggers take the stronger reason: one resync makes the run one. */
  function request(reason: RecoveryReason): void {
    requestedReason = requestedReason === "resync" || reason === "resync" ? "resync" : reason;
  }

  function notify(): void {
    for (const listener of listeners) listener();
  }

  type Batch = {
    completed: boolean;
    sent: boolean;
    conflicted: OutboxEntry[];
    nothingRestored: boolean;
  };

  async function replayToTerminalBatch(): Promise<Batch> {
    const batchOwner = owner();
    let sent = false;
    const conflicted: OutboxEntry[] = [];
    let nothingRestored = false;

    if (!batchOwner) {
      return { completed: false, sent, conflicted, nothingRestored };
    }

    while (owner() === batchOwner) {
      const attempt = await runWithOutboxLock(async () => {
        if (owner() !== batchOwner) {
          return null;
        }

        let session: SessionVerdict = "unverifiable";

        try {
          session = await verifySession(batchOwner);
        } catch {
          // An unreachable session endpoint is not proof of an identity change;
          // Replay itself will classify the transport result.
        }

        if (session === "mismatch") {
          return null;
        }

        if ((await store.forOwner(batchOwner)).length === 0) {
          return {
            removed: 0,
            parked: 0,
            conflicted: [],
            nothingRestored: false,
            remaining: 0,
            halted: null,
            retryAfterMs: null,
          };
        }

        // An entry is sent only into the household it was made for, as the server has it now.
        const householdId = await currentHousehold().catch(() => null);

        if (householdId === null) {
          return null;
        }

        return runReplayPass({ store, submit, ownerId: batchOwner, householdId });
      }, locks());

      if (!attempt) {
        return { completed: false, sent, conflicted, nothingRestored };
      }

      sent ||= attempt.removed > 0 || attempt.parked > 0;
      conflicted.push(...attempt.conflicted);
      nothingRestored ||= attempt.nothingRestored;

      if (attempt.halted === "retry" && attempt.retryAfterMs !== null) {
        await wait(attempt.retryAfterMs);

        continue;
      }

      if (attempt.halted === null && attempt.remaining > 0) {
        continue;
      }

      return { completed: attempt.halted === null, sent, conflicted, nothingRestored };
    }

    return { completed: false, sent, conflicted, nothingRestored };
  }

  async function run(reason: RecoveryReason): Promise<void> {
    replaying = true;
    heldConflict = false;
    const batch = await replayToTerminalBatch().finally(() => (replaying = false));

    if ((heldConflict || batch.conflicted.length > 0) && !runTold) {
      runTold = true;
      tellConflicts();
    }

    if (batch.nothingRestored) {
      for (const listener of nothingRestoredListeners) listener();
    }

    if (!batch.completed) {
      return;
    }

    if (reason === "resync" || batch.sent) {
      await refetchActiveQueries();
    }

    await topUp();
  }

  async function runRequestedRecoveries(): Promise<void> {
    do {
      followUpRequested = false;

      const reason = requestedReason ?? "resync";

      requestedReason = null;

      try {
        await run(reason);
      } catch {
        // Recovery is best-effort and exposes no parallel error state. A trigger
        // that arrived during the failed run still gets its requested follow-up.
      }
    } while (followUpRequested);
  }

  return {
    recover(reason: RecoveryReason = "resync") {
      request(reason);

      if (processing) {
        followUpRequested = true;

        return processing;
      }

      runTold = false;
      processing = runRequestedRecoveries().finally(() => {
        processing = null;
        notify();
      });
      notify();

      return processing;
    },

    isSyncing() {
      return processing !== null;
    },

    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },

    reportConflict() {
      if (replaying) {
        heldConflict = true;
      } else if (!processing || !runTold) {
        runTold = processing !== null;
        tellConflicts();
      }
    },

    subscribeConflicts(listener) {
      conflictListeners.add(listener);

      return () => conflictListeners.delete(listener);
    },

    subscribeNothingRestored(listener) {
      nothingRestoredListeners.add(listener);

      return () => nothingRestoredListeners.delete(listener);
    },
  };
}
