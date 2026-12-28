/**
 * Re-submits a stored Outbox entry through the live tRPC client.
 *
 * The replay preserves the entry's `operationId` so the server's idempotency
 * middleware makes a duplicate delivery a no-op (ADR-0002), and marks the
 * context so the Outbox link skips re-capturing it. The outcome is classified
 * for the Replay engine: a successful response is inspected for `stale: true`
 * (a Conflicted first-writer-wins loss), and thrown errors run through the
 * failure taxonomy.
 */
import { HOUSEHOLD_HEADER } from "@norish/shared/lib/trpc-errors";

import type { ReplayOutcome } from "./error-classification";
import type { OutboxEntry } from "./outbox-types";
import { classifyReplayError, isNothingRestored, isStaleResult } from "./error-classification";
import { decodeOutboxInput } from "./input-codec";

/**
 * Header stamped on replays so the Outbox link recognises and ignores them. Its value names the
 * client (web: "web-outbox"), so server logs tell the clients' replays apart.
 */
export const OUTBOX_REPLAY_HEADER = "x-replay-origin";

type TraversableClientNode = Record<string, unknown> | ((...args: never[]) => unknown);

/** The raw tRPC client proxy, traversed by path to reach `.mutate`. */
export type OutboxMutationClient = TraversableClientNode;

/** Context handed to a replayed mutation; the Outbox link keys off it. */
interface OutboxReplayContext {
  operationId?: string;
  headers: Record<string, string>;
  skipOutboxCapture: true;
}

export function isOutboxReplayContext(context: unknown, replayHeaderValue: string): boolean {
  if (!context || typeof context !== "object") {
    return false;
  }

  const ctx = context as { skipOutboxCapture?: unknown; headers?: Record<string, unknown> };

  return (
    ctx.skipOutboxCapture === true || ctx.headers?.[OUTBOX_REPLAY_HEADER] === replayHeaderValue
  );
}

function createReplayContext(entry: OutboxEntry, replayHeaderValue: string): OutboxReplayContext {
  return {
    ...(entry.operationId ? { operationId: entry.operationId } : {}),
    headers: {
      ...entry.headers,
      // The server refuses it unapplied once the account is in another household.
      ...(entry.householdId ? { [HOUSEHOLD_HEADER]: entry.householdId } : {}),
      [OUTBOX_REPLAY_HEADER]: replayHeaderValue,
    },
    skipOutboxCapture: true,
  };
}

function isTraversable(value: unknown): value is TraversableClientNode {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}

function getMutate(client: OutboxMutationClient, path: string) {
  const procedure = path.split(".").reduce<unknown>((current, segment) => {
    return isTraversable(current) ? (current as Record<string, unknown>)[segment] : undefined;
  }, client);

  if (!isTraversable(procedure)) {
    return null;
  }

  const mutate = (procedure as { mutate?: unknown }).mutate;

  return typeof mutate === "function"
    ? (mutate as (input: unknown, opts: { context: OutboxReplayContext }) => Promise<unknown>)
    : null;
}

export async function replayOutboxEntry(
  client: OutboxMutationClient,
  entry: OutboxEntry,
  replayHeaderValue: string
): Promise<ReplayOutcome> {
  const mutate = getMutate(client, entry.path);

  if (!mutate) {
    // The path no longer exists in the router — it can never succeed.
    return { kind: "deterministic" };
  }

  try {
    // Encoded inputs (FormData) are reconstructed immediately before transport.
    const result = await mutate(decodeOutboxInput(entry.input), {
      context: createReplayContext(entry, replayHeaderValue),
    });

    if (isStaleResult(result)) return { kind: "conflict" };

    return isNothingRestored(result)
      ? { kind: "success", nothingRestored: true }
      : { kind: "success" };
  } catch (error) {
    return { kind: classifyReplayError(error) };
  }
}
