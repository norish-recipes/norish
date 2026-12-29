/** The Outbox's tRPC link: stores a mutation the backend could not be reached for before passing
 * the error on (ADR-0009). Replays and {@link isUncaptured} procedures pass straight through. */

import type { HTTPHeaders, Operation, OperationLink, TRPCLink } from "@trpc/client";
import type { AnyTRPCRouter } from "@trpc/server";
import type { Unsubscribable } from "@trpc/server/observable";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";

import { createClientLogger } from "@norish/shared/lib/logger";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import {
  HOUSEHOLD_HEADER,
  isBackendUnreachableError,
  markOutboxAdmissionFailed,
} from "@norish/shared/lib/trpc-errors";

import type { LockManagerLike } from "./leader";
import type { OutboxStore } from "./outbox-store";
import type { OutboxEntry } from "./outbox-types";
import { isStaleResult } from "./error-classification";
import { householdAtStart } from "./household";
import { encodedFormDataId, encodeOutboxInput, isEncodedFormData } from "./input-codec";
import { runIfLeader } from "./leader";
import { referencesParkedEntity } from "./replay";
import { isOutboxReplayContext } from "./replay-client";
import { isAccountScoped, isUncaptured } from "./uncaptured";

const log = createClientLogger("OutboxLink");

/** A write's own tRPC context that has it follow the ordered writes as they follow each other:
 * behind a pending one, and aborted as they are, since a write in a scope holds up those after it. */
export const AFTER_ORDERED_WRITES = { afterOrderedWrites: true } as const;

/** A write's own tRPC context for a turn in a scope: aborted in time, as it holds up those after it. */
export const TIMED_WRITE = { timedWrite: true } as const;

const isOrdered = ({ orderedWrites }: OutboxLinkDependencies, { path, context }: Operation) =>
  (orderedWrites?.has(path) ?? false) ||
  (context as Partial<typeof AFTER_ORDERED_WRITES>).afterOrderedWrites === true;

/** An opted-in write unanswered this long is aborted and queued: Replay sends it again. */
export const MUTATION_SEND_TIMEOUT_MS = 20_000;

function normalizeHeaders(headers: unknown): Record<string, string> {
  if (!headers || typeof headers !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(headers as Record<string, string | string[] | undefined>).flatMap(
      ([key, value]) => {
        if (typeof value === "undefined") {
          return [];
        }

        return [[key, Array.isArray(value) ? value.join(", ") : value]] as [string, string][];
      }
    )
  );
}

interface OutboxLinkDependencies {
  store: OutboxStore;
  /** The applied cache owner; admission fails while there is none. */
  owner: () => string | null;
  /** The household the client holds the account to be in: a write names the one it started in. */
  household: () => string | null;
  replayHeaderValue: string;
  /** Procedures that save a whole entity at the version it was read at; they create nothing. */
  wholeEdits?: ReadonlySet<string>;
  /** Procedures that build on each other: one waits behind every pending one of them. */
  orderedWrites?: ReadonlySet<string>;
  /** By procedure, those that create or change what it names: it waits behind a pending one of them,
   * whatever it names where that one says no ids (the Undo of a clear). */
  follows?: ReadonlyMap<string, readonly string[]>;
  /** Procedures whose send, live or replayed, is aborted after {@link MUTATION_SEND_TIMEOUT_MS}. */
  timedWrites?: ReadonlySet<string>;
  /** Known to be Offline: a write built for the Outbox, so timed or a whole edit, is stored unsent. */
  isOffline?: () => boolean;
  /** Told as it becomes Offline: a timed send still unanswered is stored then. */
  onOffline?: (listener: () => void) => () => void;
  /** The Replay lock: while a context holds it, another process's mark on an entry is live. */
  locks?: () => LockManagerLike | null;
  /** Told of a whole edit sent live and refused as stale; nothing is stored for it. */
  onConflict?: () => void;
}

function captureOwner(owner: () => string | null): string {
  const current = owner();

  if (!current) {
    throw new Error("Cannot queue an offline mutation before cache ownership is established");
  }

  return current;
}

/** The client-minted id a hero create carries as `input.id` (ADR-0003), if any. */
function entityIdOf(input: unknown): string | null {
  if (isEncodedFormData(input)) {
    return encodedFormDataId(input);
  }

  if (input && typeof input === "object") {
    const id = (input as { id?: unknown }).id;

    if (typeof id === "string" && id.length > 0) {
      return id;
    }
  }

  return null;
}

/** Durably admit the mutation to the Outbox; rejects when persistence fails. */
async function captureToOutbox(
  { store, owner, wholeEdits }: OutboxLinkDependencies,
  path: string,
  input: unknown,
  context: unknown
): Promise<OutboxEntry> {
  const encodedInput = encodeOutboxInput(input);

  return store.enqueue({
    id: createClientId(),
    ownerId: captureOwner(owner),
    householdId: householdOf(context),
    path,
    input: encodedInput,
    entityId: wholeEdits?.has(path) ? null : entityIdOf(encodedInput),
    ...operationOf(context),
  });
}

/** The household a write names; an entry keeps it as `householdId`, not among its headers. */
function householdOf(context: unknown): string | null {
  const headers = (context as { headers?: Record<string, unknown> } | undefined)?.headers;
  const named = headers?.[HOUSEHOLD_HEADER];

  return typeof named === "string" ? named : null;
}

function operationOf(context: unknown) {
  const ctx = (context ?? {}) as { operationId?: unknown; headers?: HTTPHeaders };
  const { [HOUSEHOLD_HEADER]: _named, ...headers } = normalizeHeaders(ctx.headers);

  return {
    operationId: typeof ctx.operationId === "string" ? ctx.operationId : null,
    headers,
  };
}

/** A live write names the household it started in; a replay names its entry's, set by Replay. */
function withHousehold(deps: OutboxLinkDependencies, op: Operation): Operation {
  if (isAccountScoped(op.path) || isOutboxReplayContext(op.context, deps.replayHeaderValue)) {
    return op;
  }
  const household = householdAtStart(op.input, deps.household);

  if (!household) return op;
  const headers = (op.context as { headers?: Record<string, string> }).headers;

  return {
    ...op,
    context: { ...op.context, headers: { ...headers, [HOUSEHOLD_HEADER]: household } },
  };
}

const idOf = (input: unknown) => (input as { id?: unknown } | null)?.id;

/** The ids a create or a plan edit writes to, of one row or several. */
const writtenIds = (input: unknown) =>
  new Set(
    [input]
      .flat()
      .flatMap((row) => idOf(row) ?? (row as { itemId?: unknown } | null)?.itemId ?? [])
      .filter((id) => typeof id === "string")
  );

type WholeEdit = { version?: unknown; data?: Record<string, unknown> };

/** The later edit on the earlier one's version: what it leaves out keeps the earlier's value. */
function mergedEdit(earlier: unknown, later: unknown): WholeEdit {
  const { version, data } = earlier as WholeEdit;

  return { ...(later as WholeEdit), version, data: { ...data, ...(later as WholeEdit).data } };
}

/**
 * What a gated write finds pending: "none", so it is sent live; else it is stored behind what it
 * must follow ("kept"), or a whole edit takes the place of its recipe's unsent entry ("replaced").
 */
async function waitsBehind(
  deps: OutboxLinkDependencies,
  op: Operation
): Promise<"replaced" | "kept" | "none"> {
  const ownerId = deps.owner();
  const ordered = isOrdered(deps, op);
  const followed = deps.follows?.get(op.path);
  const read = ownerId ? deps.store.forOwner(ownerId, "pending") : Promise.resolve([]);
  // A queue that can't be read holds no creation Replay could send: the write to it goes out.
  const pending = await (followed && !ordered ? read.catch((): OutboxEntry[] => []) : read);
  const writes = (entry: OutboxEntry) => {
    const ids = writtenIds(entry.input);

    return ids.size === 0 || referencesParkedEntity(op.input, ids);
  };
  const last = pending
    .filter(
      (entry) =>
        entry.householdId === householdOf(op.context) &&
        ((ordered && deps.orderedWrites?.has(entry.path)) ||
          (followed
            ? followed.includes(entry.path) && writes(entry)
            : !ordered && entry.path === op.path && idOf(entry.input) === idOf(op.input)))
    )
    .at(-1);

  if (!last) return "none";
  if (ordered || followed) return "kept";
  const own = deps.store.process;
  const take = (otherMarksStale: boolean) =>
    deps.store.change(last.seq, (stored) =>
      stored.status === "pending" &&
      stored.attempts === 0 &&
      (!stored.sending || (otherMarksStale && stored.sending !== own))
        ? {
            ...stored,
            input: mergedEdit(stored.input, encodeOutboxInput(op.input)),
            ...operationOf(op.context),
          }
        : undefined
    );
  // Another process's mark is stale unless a context holds the Replay lock (web: another tab); a
  // live one is safe to replace, as Replay's finish leaves the replacement pending.
  const locks = deps.locks?.() ?? null;
  let replaced = await take(!locks);

  if (!replaced && locks && last.sending && last.sending !== own) {
    replaced = await runIfLeader(() => take(true), locks);
  }

  return replaced ? "replaced" : "kept";
}

/** The Queued outcome for a save that went to the Outbox without being sent. */
const queuedError = () =>
  new TRPCClientError("Queued behind a pending save", { cause: new TypeError("Failed to fetch") });

/** The Queued outcome for a write made while Offline, or still unanswered as that began. */
const offlineError = () =>
  new TRPCClientError("Offline", { cause: new TypeError("Failed to fetch") });

/** A send that got no answer in time fails as one that never reached the backend. */
const timedOutError = () =>
  new TRPCClientError("No answer in time", { cause: new TypeError("Failed to fetch") });

export function createOutboxLink<TRouter extends AnyTRPCRouter>(
  deps: OutboxLinkDependencies
): TRPCLink<TRouter> {
  return () => {
    const capture: OperationLink<TRouter> = ({ op, next }) =>
      observable((observer) => {
        let failed = false;
        const fail = (error: TRPCClientError<TRouter>) => {
          // A send that timed out fails again as it is aborted: it is stored once.
          if (failed) return;
          failed = true;
          if (
            isOutboxReplayContext(op.context, deps.replayHeaderValue) ||
            !isBackendUnreachableError(error)
          ) {
            observer.error(error);

            return;
          }

          // Queued means durably stored: hold the error until the entry is
          // in storage, and downgrade it to a real failure if it is not.
          void Promise.resolve()
            .then(() => captureToOutbox(deps, op.path, op.input, op.context))
            .then(
              () => observer.error(error),
              (persistError: unknown) => {
                log.error(
                  { error: persistError, path: op.path },
                  "Outbox admission failed; presenting mutation as failed"
                );
                markOutboxAdmissionFailed(error);
                observer.error(error);
              }
            );
        };

        const timed =
          deps.timedWrites?.has(op.path) ||
          isOrdered(deps, op) ||
          (op.context as Partial<typeof TIMED_WRITE>).timedWrite === true;
        const isReplay = isOutboxReplayContext(op.context, deps.replayHeaderValue);

        // Queued as soon as it is stored: the app may close before a hanging send gives up. Any other
        // write's caller tells the reader it failed, so that one is sent.
        if (!isReplay && deps.isOffline?.() && (timed || deps.wholeEdits?.has(op.path))) {
          fail(offlineError());

          return;
        }
        const giveUp = (error: TRPCClientError<TRouter>) => {
          stopWaiting();
          fail(error);
          subscription.unsubscribe();
        };
        const timer = timed
          ? setTimeout(() => giveUp(timedOutError()), MUTATION_SEND_TIMEOUT_MS)
          : undefined;
        // It may have landed: Replay sends it under the same operation id, which runs once.
        const unlisten =
          timed && !isReplay ? deps.onOffline?.(() => giveUp(offlineError())) : undefined;
        const stopWaiting = () => {
          clearTimeout(timer);
          unlisten?.();
        };
        const subscription = next(op).subscribe({
          next: (value) => {
            stopWaiting();
            observer.next(value);
          },
          error: (error) => {
            stopWaiting();
            fail(error);
          },
          complete: () => observer.complete(),
        });

        return () => {
          stopWaiting();
          subscription.unsubscribe();
        };
      });

    return ({ op: sent, next }) => {
      if (sent.type !== "mutation") return next(sent);
      const op = withHousehold(deps, sent);

      if (isUncaptured(op.path)) return next(op);

      const wholeEdit = deps.wholeEdits?.has(op.path) && typeof idOf(op.input) === "string";

      if (
        (!wholeEdit && !isOrdered(deps, op) && !deps.follows?.has(op.path)) ||
        isOutboxReplayContext(op.context, deps.replayHeaderValue)
      ) {
        return capture({ op, next });
      }

      return observable((observer) => {
        let subscription: Unsubscribable | null = null;
        let closed = false;

        waitsBehind(deps, op)
          .then(async (found) => {
            if (found === "kept") await captureToOutbox(deps, op.path, op.input, op.context);

            return found !== "none";
          })
          .then(
            (queued) => {
              if (queued) return observer.error(queuedError());
              if (closed) return;

              subscription = capture({ op, next }).subscribe({
                next: (value) => {
                  // Refused live: nothing is stored, the reader is told once.
                  if (
                    wholeEdit &&
                    isStaleResult("data" in value.result ? value.result.data : null)
                  ) {
                    deps.onConflict?.();
                  }
                  observer.next(value);
                },
                error: (error) => observer.error(error),
                complete: () => observer.complete(),
              });
            },
            (persistError: unknown) => {
              log.error({ error: persistError, path: op.path }, "Outbox admission failed");
              const error = queuedError();

              markOutboxAdmissionFailed(error);
              observer.error(error);
            }
          );

        return () => {
          closed = true;
          subscription?.unsubscribe();
        };
      });
    };
  };
}
