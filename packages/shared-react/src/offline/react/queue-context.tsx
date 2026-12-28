"use client";

import type { ReactNode } from "react";
import { createContext, use, useEffect, useEffectEvent, useState } from "react";

import type { CacheManager } from "../cache-manager";
import type { OutboxStore } from "../outbox-store";
import type { OutboxEntry } from "../outbox-types";
import { useCacheOwner } from "./use-cache-owner";

interface Queue {
  cache: Pick<CacheManager, "owner" | "subscribe">;
  outbox: Pick<OutboxStore, "forOwner" | "subscribe">;
}

// Without a provider nothing is ever Queued.
const NOTHING_QUEUED: Queue = {
  cache: { owner: () => null, subscribe: () => () => {} },
  outbox: { forOwner: async () => [], subscribe: () => () => {} },
};
const QueueContext = createContext(NOTHING_QUEUED);

export function QueueProvider({ queue, children }: { queue: Queue; children: ReactNode }) {
  return <QueueContext value={queue}>{children}</QueueContext>;
}

/** What each write to `path` that waits to be sent carries; undefined until the queue is read.
 * `onGone` hears of those that left the queue, sent or discarded; a refused one is still in it. */
export function useQueuedInputs(
  path: string,
  onGone: (inputs: unknown[]) => void
): readonly unknown[] | undefined {
  const { cache, outbox } = use(QueueContext);
  const owner = useCacheOwner(cache);
  const [inputs, setInputs] = useState<readonly unknown[]>();
  const tellGone = useEffectEvent(onGone);

  useEffect(() => {
    if (!owner) return;
    let gone = false;
    let waiting: OutboxEntry[] = [];
    const load = () =>
      outbox.forOwner(owner).then(
        (entries) => {
          if (gone) return;
          const held = new Set(entries.map((entry) => entry.seq));
          const left = waiting.filter((entry) => !held.has(entry.seq));

          waiting = entries.filter((entry) => entry.path === path && entry.status === "pending");
          if (left.length > 0) tellGone(left.map((entry) => entry.input));
          setInputs(waiting.map((entry) => entry.input));
        },
        // A queue that can't be read holds back nothing on screen.
        () => !gone && setInputs((held) => held ?? [])
      );
    const unsubscribe = outbox.subscribe(() => void load());

    void load();

    return () => {
      gone = true;
      unsubscribe();
    };
  }, [outbox, owner, path]);

  return owner ? inputs : [];
}
