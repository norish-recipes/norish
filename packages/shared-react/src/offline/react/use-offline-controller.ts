"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import type { ConnectionStatus } from "../../trpc/trpc-provider";
import type { CacheManager } from "../cache-manager";
import type { OfflineEngine } from "../engine";
import type { OutboxStore } from "../outbox-store";
import type { Recovery } from "../recovery";
import { useCacheOwner } from "./use-cache-owner";

interface OfflineControllerInputs {
  engine: {
    cache: Pick<CacheManager, "owner" | "subscribe" | "reconcileIdentity">;
    outbox: Pick<OutboxStore, "forOwner" | "subscribe">;
    setOffline: OfflineEngine["setOffline"];
  };
  recovery: Recovery;
  /** The signed-in user, or null while signed out or still unknown. */
  sessionUserId: string | null;
  isLive: boolean;
  isOffline: boolean;
  probeNow: () => void;
  subscribeLiveProbes: (listener: () => void) => () => void;
  wsStatus: ConnectionStatus;
}

// Reconciles the cache owner with the session and runs Recovery on startup, return to Live,
// socket reconnect and queued work. `switching`: an owner switch is resolving, render nothing.
export function useOfflineController({
  engine: { cache, outbox, setOffline },
  recovery,
  sessionUserId,
  isLive,
  isOffline,
  probeNow,
  subscribeLiveProbes,
  wsStatus,
}: OfflineControllerInputs): { owner: string | null; switching: boolean } {
  const owner = useCacheOwner(cache);

  useLayoutEffect(() => {
    setOffline(isOffline);

    return () => setOffline(false);
  }, [setOffline, isOffline]);

  useEffect(() => {
    void cache.reconcileIdentity({ sessionUserId, isOffline });
  }, [cache, sessionUserId, isOffline]);

  // Recovery runs for startup, Offline→Live and WebSocket reconnection. Calls
  // coalesce with manual sync and retry continuation inside the same instance.
  const wasOfflineRef = useRef(false);
  const startedForOwnerRef = useRef<string | null>(null);
  const previousWsStatusRef = useRef(wsStatus);
  const hasEverConnectedRef = useRef(false);

  useEffect(() => {
    const socketConnected = previousWsStatusRef.current !== "connected" && wsStatus === "connected";
    // Only a *re*connection can have missed anything: the first connect happens alongside
    // the page's own first fetches, which already read the live server.
    const socketReconnected = socketConnected && hasEverConnectedRef.current;

    previousWsStatusRef.current = wsStatus;

    if (wsStatus === "connected") {
      hasEverConnectedRef.current = true;
    }

    if (isOffline) {
      wasOfflineRef.current = true;

      return;
    }

    if (!isLive || !owner) {
      return;
    }

    const returningLive = wasOfflineRef.current;
    const starting = startedForOwnerRef.current !== owner;

    wasOfflineRef.current = false;

    if (!starting && !returningLive && !socketReconnected) {
      return;
    }

    startedForOwnerRef.current = owner;
    // Startup follows the page's own fetches, so recovery does not refresh the reads
    // again unless Replay sent something. Coming back or reconnecting always refreshes.
    void recovery.recover(returningLive || socketReconnected ? "resync" : "startup");
  }, [isLive, isOffline, owner, recovery, wsStatus]);

  // A write not pending before just failed on reachability, or was stored unsent while Offline, though
  // the backend may be back: probe now. A merged save keeps its entry, but is an operation of its own.
  const pendingRef = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (!owner) return;

    let cancelled = false;

    const check = async () => {
      const entries = await outbox.forOwner(owner, "pending");
      const pending = new Set(entries.map((entry) => entry.operationId ?? entry.id));

      if (cancelled) return;

      const previous = pendingRef.current;

      pendingRef.current = pending;

      if (previous && [...pending].some((id) => !previous.has(id))) probeNow();
    };

    pendingRef.current = null;
    void check();
    const unsubscribe = outbox.subscribe(() => void check());

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [outbox, owner, probeNow]);

  // Every Live verdict drains queued work, which has no transition to wait for while Live.
  // Recovery is single-flight, so a verdict during a run adds nothing.
  useEffect(() => {
    if (!owner) return;

    return subscribeLiveProbes(() => {
      if (recovery.isSyncing()) return;

      void outbox.forOwner(owner, "pending").then((pending) => {
        if (pending.length > 0) void recovery.recover("queued");
      });
    });
  }, [outbox, owner, recovery, subscribeLiveProbes]);

  // On a cold start the applied owner is still null while the session resolves and
  // nothing foreign is in memory, so only a real live-owner mismatch counts.
  const switching = sessionUserId !== null && owner !== null && owner !== sessionUserId;

  return { owner, switching };
}
