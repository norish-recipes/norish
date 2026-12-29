import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlatformProvider } from "@norish/shared-react/platform";
import { fakePlatformAdapter } from "@norish/shared-react/platform/testing";

import "@testing-library/jest-dom";

import { offlineEngine } from "@/lib/offline/engine";
import { OfflineCacheController } from "@/lib/offline/offline-cache-controller";

import type { OutboxEntry } from "@norish/shared-react/offline";

function pendingEntry(seq: number): OutboxEntry {
  return {
    seq,
    id: `entry-${seq}`,
    ownerId: "u1",
    householdId: "h1",
    path: "groceries.create",
    input: {},
    entityId: null,
    operationId: null,
    headers: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    attempts: 0,
    status: "pending",
  };
}

const cache = vi.hoisted(() => {
  const state = {
    owner: null as string | null,
    listeners: new Set<() => void>(),
  };

  return {
    state,
    owner: vi.fn(() => state.owner),
    subscribe: vi.fn((listener: () => void) => {
      state.listeners.add(listener);

      return () => state.listeners.delete(listener);
    }),
    reconcileIdentity: vi.fn<
      (options: { sessionUserId: string | null; isOffline: boolean }) => Promise<void>
    >(() => Promise.resolve()),
    publish(owner: string | null) {
      state.owner = owner;

      for (const listener of state.listeners) listener();
    },
  };
});
const warmSetTopUp = vi.hoisted(() =>
  vi.fn<() => Promise<"complete">>(() => Promise.resolve("complete"))
);

const outbox = vi.hoisted(() => {
  const state = { pending: [] as OutboxEntry[], listeners: new Set<() => void>() };

  return {
    state,
    store: {
      forOwner: vi.fn(async () => state.pending),
      subscribe: vi.fn((listener: () => void) => {
        state.listeners.add(listener);

        return () => state.listeners.delete(listener);
      }),
    },
    notify() {
      for (const listener of state.listeners) listener();
    },
  };
});
const recover = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const isSyncing = vi.hoisted(() => vi.fn(() => false));
const conflictListeners = vi.hoisted(() => new Set<() => void>());
const nothingRestoredListeners = vi.hoisted(() => new Set<() => void>());
const recovery = vi.hoisted(() => ({
  recover,
  isSyncing,
  subscribe: () => () => {},
  subscribeConflicts: (listener: () => void) => {
    conflictListeners.add(listener);

    return () => void conflictListeners.delete(listener);
  },
  subscribeNothingRestored: (listener: () => void) => {
    nothingRestoredListeners.add(listener);

    return () => void nothingRestoredListeners.delete(listener);
  },
  reportConflict: () => {},
}));
const liveProbes = vi.hoisted(() => {
  const listeners = new Set<() => void>();

  return {
    listeners,
    probeNow: vi.fn(),
    subscribe: vi.fn((listener: () => void) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }),
    fire() {
      for (const listener of listeners) listener();
    },
  };
});
const createRecovery = vi.hoisted(() => vi.fn((_deps: object) => recovery));

let user: { id: string } | null = null;
let connectivity = { isLive: true, isOffline: false };
let wsStatus: "idle" | "connected" | "disconnected" = "idle";

vi.mock("@norish/shared-react/reader", async () =>
  (await import("../../helpers/reader-mock")).mockReader(() => ({ user }))
);
vi.mock("@norish/shared-react/offline/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/offline/react")>()),
  useConnectivity: () => ({
    ...connectivity,
    probeNow: liveProbes.probeNow,
    subscribeLiveProbes: liveProbes.subscribe,
  }),
}));
const trpcClient = vi.hoisted(() => ({}));

const trpc = vi.hoisted(() => ({}));

vi.mock("@norish/shared-react/trpc", () => ({
  useTRPC: () => trpc,
  useTRPCClient: () => trpcClient,
  useConnectionStatus: () => ({ status: wsStatus }),
}));
// The controller reads the real engine, so its seams are swapped for the fakes above.
vi.spyOn(offlineEngine.cache, "owner").mockImplementation(() => cache.owner());
vi.spyOn(offlineEngine.cache, "subscribe").mockImplementation((listener) =>
  cache.subscribe(listener)
);
vi.spyOn(offlineEngine.cache, "reconcileIdentity").mockImplementation((options) =>
  cache.reconcileIdentity(options)
);
vi.spyOn(offlineEngine.outbox, "forOwner").mockImplementation(() => outbox.store.forOwner());
vi.spyOn(offlineEngine.outbox, "subscribe").mockImplementation((listener) =>
  outbox.store.subscribe(listener)
);
vi.spyOn(offlineEngine, "createRecovery").mockImplementation(createRecovery);
vi.spyOn(offlineEngine, "createWarmSet").mockImplementation(() => ({
  topUp: warmSetTopUp,
  inspect: vi.fn(),
}));

const platform = fakePlatformAdapter();

function renderController(seededUserId?: string) {
  const queryClient = new QueryClient();

  const result = render(
    <PlatformProvider adapter={platform}>
      <QueryClientProvider client={queryClient}>
        <OfflineCacheController seededUserId={seededUserId}>
          <div>child</div>
        </OfflineCacheController>
      </QueryClientProvider>
    </PlatformProvider>
  );

  return { ...result, queryClient };
}

describe("OfflineCacheController", () => {
  beforeEach(() => {
    for (const fn of [cache.reconcileIdentity, warmSetTopUp, createRecovery, recover]) {
      fn.mockClear();
    }
    cache.state.owner = null;
    cache.state.listeners.clear();
    cache.owner.mockClear();
    cache.subscribe.mockClear();
    cache.reconcileIdentity.mockImplementation(async ({ sessionUserId }) => {
      if (sessionUserId) cache.publish(sessionUserId);
    });
    user = null;
    connectivity = { isLive: true, isOffline: false };
    wsStatus = "idle";
    outbox.state.pending = [];
    outbox.state.listeners.clear();
    outbox.store.forOwner.mockClear();
    outbox.store.subscribe.mockClear();
    liveProbes.listeners.clear();
    liveProbes.probeNow.mockClear();
    isSyncing.mockReturnValue(false);
  });

  /** Let the controller's first pending-count read settle after mount. */
  async function settled() {
    await waitFor(() => expect(outbox.store.forOwner).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  afterEach(() => cleanup());

  it("refetches what is on show and tells once when saves are refused", async () => {
    vi.mocked(platform.toast.show).mockClear();
    user = { id: "u1" };
    const { queryClient } = renderController();
    const read = vi.fn(async () => "server");
    const onShow = new QueryObserver(queryClient, { queryKey: ["recipe"], queryFn: read });
    const unsubscribe = onShow.subscribe(() => {});

    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    for (const listener of conflictListeners) listener();

    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(platform.toast.show).toHaveBeenCalledTimes(1);
    expect(platform.toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ severity: "warning", title: "common.changedElsewhere.title" })
    );
    unsubscribe();
  });

  it("tells that a replayed Undo brought no groceries back", async () => {
    vi.mocked(platform.toast.show).mockClear();
    user = { id: "u1" };
    renderController();
    await waitFor(() => expect(nothingRestoredListeners.size).toBe(1));
    for (const listener of nothingRestoredListeners) listener();

    expect(platform.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "warning",
      title: "groceries.page.nothingRestored",
    });
  });

  it("reconciles the cache owner from the current identity and connectivity", async () => {
    user = { id: "u1" };
    renderController();

    await waitFor(() =>
      expect(cache.reconcileIdentity).toHaveBeenCalledWith({
        sessionUserId: "u1",
        isOffline: false,
      })
    );
  });

  it("restores from the layout's seeded id without waiting for the session", async () => {
    user = null;
    renderController("u1");

    await waitFor(() =>
      expect(cache.reconcileIdentity).toHaveBeenCalledWith({
        sessionUserId: "u1",
        isOffline: false,
      })
    );
    expect(cache.reconcileIdentity).not.toHaveBeenCalledWith(
      expect.objectContaining({ sessionUserId: null })
    );
  });

  it("switches away from a previous owner when the seeded id differs", async () => {
    let finishSwitch: (() => void) | undefined;

    cache.state.owner = "u0";
    cache.reconcileIdentity.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishSwitch = () => {
            cache.publish("u1");
            resolve();
          };
        })
    );
    renderController("u1");

    // The departed owner's reads are purged inside reconcileIdentity; until it
    // settles, nothing renders against their cache.
    expect(cache.reconcileIdentity).toHaveBeenCalledWith({ sessionUserId: "u1", isOffline: false });
    expect(screen.queryByText("child")).not.toBeInTheDocument();

    finishSwitch?.();

    await screen.findByText("child");
  });

  it("keeps children mounted through a cold start while the owner is still restoring", async () => {
    // The everyday cold start: the session has resolved but the persisted
    // cache has not applied an owner yet. Nothing foreign is live in memory,
    // so hiding here would unmount and remount the whole app (the visible
    // "unloads and loads" flicker).
    cache.reconcileIdentity.mockImplementation(() => new Promise<void>(() => {}));
    user = { id: "u1" };
    renderController();

    expect(screen.getByText("child")).toBeInTheDocument();
  });

  it("hides the outgoing owner's UI until an account switch is isolated", async () => {
    user = { id: "u1" };
    const view = renderController();

    await screen.findByText("child");

    let finishSwitch: (() => void) | undefined;

    cache.reconcileIdentity.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishSwitch = () => {
            cache.publish("u2");
            resolve();
          };
        })
    );
    user = { id: "u2" };
    view.rerender(
      <PlatformProvider adapter={platform}>
        <QueryClientProvider client={view.queryClient}>
          <OfflineCacheController>
            <div>child</div>
          </OfflineCacheController>
        </QueryClientProvider>
      </PlatformProvider>
    );

    expect(screen.queryByText("child")).not.toBeInTheDocument();

    finishSwitch?.();

    await screen.findByText("child");
  });

  it("builds the engine's Recovery over the live client and reconciliation adapters", async () => {
    user = { id: "u1" };
    renderController();

    await waitFor(() => expect(createRecovery).toHaveBeenCalled());
    expect(createRecovery).toHaveBeenCalledWith(
      expect.objectContaining({
        transport: trpcClient,
        verifySession: expect.any(Function),
        currentHousehold: expect.any(Function),
        refetchActiveQueries: expect.any(Function),
        topUp: warmSetTopUp,
      })
    );
  });

  it("runs Recovery once an owner is settled while Live", async () => {
    user = { id: "u1" };
    renderController();

    await waitFor(() => expect(recover).toHaveBeenCalledTimes(1));
  });

  it("runs Recovery again when the WebSocket reconnects while already Live", async () => {
    user = { id: "u1" };
    const view = renderController();

    await waitFor(() => expect(recover).toHaveBeenCalledTimes(1));

    const settle = (status: typeof wsStatus) => {
      wsStatus = status;
      view.rerender(
        <PlatformProvider adapter={platform}>
          <QueryClientProvider client={view.queryClient}>
            <OfflineCacheController>
              <div>child</div>
            </OfflineCacheController>
          </QueryClientProvider>
        </PlatformProvider>
      );
    };

    // The socket has to have been up and dropped for this to be a reconnection;
    // a first connect rides along with startup and has missed nothing.
    settle("connected");
    settle("disconnected");
    settle("connected");

    await waitFor(() => expect(recover).toHaveBeenCalledTimes(2));
    expect(recover).toHaveBeenLastCalledWith("resync");
  });

  it("does not run Recovery again for the socket's first connect", async () => {
    user = { id: "u1" };
    const view = renderController();

    await waitFor(() => expect(recover).toHaveBeenCalledTimes(1));
    expect(recover).toHaveBeenLastCalledWith("startup");

    wsStatus = "connected";
    view.rerender(
      <PlatformProvider adapter={platform}>
        <QueryClientProvider client={view.queryClient}>
          <OfflineCacheController>
            <div>child</div>
          </OfflineCacheController>
        </QueryClientProvider>
      </PlatformProvider>
    );

    // Startup already read the live server; connecting the socket adds nothing.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it("does not run Recovery while Offline", async () => {
    user = { id: "u1" };
    connectivity = { isLive: false, isOffline: true };
    renderController();

    await waitFor(() =>
      expect(cache.reconcileIdentity).toHaveBeenCalledWith({
        sessionUserId: "u1",
        isOffline: true,
      })
    );
    expect(recover).not.toHaveBeenCalled();
  });

  it("asks the connectivity loop to probe when a mutation is admitted while Live", async () => {
    user = { id: "u1" };
    renderController();
    await settled();

    // The Outbox link admitted a mutation that failed on reachability.
    outbox.state.pending = [pendingEntry(1)];
    outbox.notify();

    await waitFor(() => expect(liveProbes.probeNow).toHaveBeenCalledTimes(1));

    // Replay removing it changes the queue too, but that is no admission.
    outbox.state.pending = [];
    outbox.notify();

    await waitFor(() => expect(outbox.store.forOwner).toHaveBeenCalledTimes(3));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(liveProbes.probeNow).toHaveBeenCalledTimes(1);
  });

  it("probes for a write stored while Offline, as the backend may be back", async () => {
    user = { id: "u1" };
    connectivity = { isLive: false, isOffline: true };
    renderController();
    await settled();

    outbox.state.pending = [pendingEntry(1)];
    outbox.notify();

    await waitFor(() => expect(liveProbes.probeNow).toHaveBeenCalledOnce());
  });

  it("probes for a save that takes the place of a pending one, and for no mark of Replay's", async () => {
    user = { id: "u1" };
    outbox.state.pending = [{ ...pendingEntry(1), operationId: "first" }];
    renderController();
    await settled();

    outbox.state.pending = [{ ...pendingEntry(1), operationId: "first", attempts: 1 }];
    outbox.notify();
    await waitFor(() => expect(outbox.store.forOwner).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(liveProbes.probeNow).not.toHaveBeenCalled();

    outbox.state.pending = [{ ...pendingEntry(1), operationId: "second" }];
    outbox.notify();
    await waitFor(() => expect(liveProbes.probeNow).toHaveBeenCalledOnce());
  });

  it("drains queued work on a Live verdict", async () => {
    user = { id: "u1" };
    renderController();
    await waitFor(() => expect(recover).toHaveBeenCalledTimes(1));

    // The verdict the admission's probe produced: the backend answers, so the
    // queued write goes now rather than at some unrelated reconnect.
    outbox.state.pending = [pendingEntry(1)];
    liveProbes.fire();

    await waitFor(() => expect(recover).toHaveBeenCalledTimes(2));
    expect(recover).toHaveBeenLastCalledWith("queued");
  });

  it("does not treat a Live verdict with nothing queued as a Recovery trigger", async () => {
    user = { id: "u1" };
    renderController();
    await waitFor(() => expect(recover).toHaveBeenCalledTimes(1));

    liveProbes.fire();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it("leaves queued work to a Recovery that is already running", async () => {
    user = { id: "u1" };
    renderController();
    await waitFor(() => expect(recover).toHaveBeenCalledTimes(1));

    outbox.state.pending = [pendingEntry(1)];
    isSyncing.mockReturnValue(true);
    liveProbes.fire();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it("does not act before an owner is known (session unresolved)", async () => {
    user = null;
    renderController();

    await waitFor(() =>
      expect(cache.reconcileIdentity).toHaveBeenCalledWith({
        sessionUserId: null,
        isOffline: false,
      })
    );
    expect(recover).not.toHaveBeenCalled();
  });
});
