import type { QueryClient } from "@tanstack/react-query";

/** The writes a client's Outbox still holds to send: whether there are any, and their changes. */
interface QueuedWrites {
  any(): Promise<boolean>;
  subscribe(listener: () => void): () => void;
}

const byClient = new WeakMap<QueryClient, QueuedWrites>();

/** Names the Outbox behind a client, so a reread waits for what is Queued in it. */
export function setQueuedWrites(queryClient: QueryClient, queued: QueuedWrites): void {
  byClient.set(queryClient, queued);
}

/** Undefined for a client with no Outbox. */
export const queuedWritesOf = (queryClient: QueryClient) => byClient.get(queryClient);
