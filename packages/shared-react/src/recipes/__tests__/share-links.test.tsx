import React from "react";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ShareLinkSummaryDto } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import * as recipes from "@norish/shared-react/recipes";

import { trackedEvent } from "../../../__tests__/realtime/tracked-event";

const useSubscriptionMock = vi.hoisted(() => vi.fn());

vi.mock("@trpc/tanstack-react-query", async () => {
  const actual = await vi.importActual<typeof import("@trpc/tanstack-react-query")>(
    "@trpc/tanstack-react-query"
  );

  return {
    ...actual,
    useSubscription: useSubscriptionMock,
  };
});

const recipe1 = { kind: "recipe" as const, id: "recipe-1" };

function createMockShare(overrides: Partial<ShareLinkSummaryDto> = {}): ShareLinkSummaryDto {
  const now = new Date();

  return {
    id: "123e4567-e89b-12d3-a456-426614174001",
    userId: "user-1",
    target: { kind: "recipe", id: "123e4567-e89b-12d3-a456-426614174000" },
    expiresAt: null,
    revokedAt: null,
    lastAccessedAt: null,
    createdAt: now,
    updatedAt: now,
    version: 1,
    status: "active",
    hasLink: true,
    ...overrides,
  };
}

function createSubscriptionOptionsFactory(event: string) {
  return (
    _input: undefined,
    options?: {
      enabled?: boolean;
      onData?: (payload: unknown) => void;
      onError?: (error: unknown) => void;
    }
  ) => ({
    event,
    ...options,
  });
}

vi.mock("../../trpc", () => ({ useTRPC: () => trpc }));

const sentShareWrites: [string, unknown][] = [];
const refuseCreate = { current: false };
const failShareWrites = { current: false };
const staleShareWrites = { current: false };

/** A share write that answers with the share, as the server does. */
function shareWrite(name: string) {
  return {
    mutationOptions: (options?: object) => ({
      ...options,
      mutationFn: async (input: { id: string }) => {
        sentShareWrites.push([name, input]);
        if (failShareWrites.current) throw new Error("offline");

        return { id: input.id, target: recipe1, stale: staleShareWrites.current };
      },
    }),
  };
}

function shareListKey({ target }: { target: { kind: string; id: string } }) {
  return [["shareLinks", "list"], { input: { target }, type: "query" }];
}

const trpc = {
  shareLinks: {
    list: {
      pathKey: () => [["shareLinks", "list"]],
      queryKey: shareListKey,
      queryOptions: (input: { target: { kind: string; id: string } }) => ({
        queryKey: shareListKey(input),
        queryFn: () => new Promise(() => {}),
      }),
    },
    listMine: {
      queryKey: () => [["shareLinks", "listMine"], { type: "query" }],
    },
    listAdmin: {
      queryKey: () => [["shareLinks", "listAdmin"], { type: "query" }],
    },
    get: {
      pathKey: () => [["shareLinks", "get"]],
      queryKey: ({ id }: { id: string }) => [
        ["shareLinks", "get"],
        { input: { id }, type: "query" },
      ],
    },
    onEvent: { subscriptionOptions: createSubscriptionOptionsFactory("onEvent") },
    create: {
      mutationOptions: (options?: object) => ({
        ...options,
        mutationFn: async (input: { target: typeof recipe1 }) => {
          sentShareWrites.push(["create", input]);
          if (refuseCreate.current) throw new Error("refused");

          return { id: "share-1", target: input.target, url: "/share/token-1" };
        },
      }),
    },
    update: shareWrite("update"),
    revoke: shareWrite("revoke"),
    reactivate: shareWrite("reactivate"),
    delete: shareWrite("delete"),
    revokeAdmin: shareWrite("revokeAdmin"),
    reactivateAdmin: shareWrite("reactivateAdmin"),
    deleteAdmin: shareWrite("deleteAdmin"),
  },
};

const mountedRoots: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mountedRoots.splice(0)) {
    flushSync(() => {
      root.unmount();
    });

    container.remove();
  }

  useSubscriptionMock.mockReset();
  sentShareWrites.length = 0;
  refuseCreate.current = false;
  failShareWrites.current = false;
  staleShareWrites.current = false;
});

describe("recipe share hooks", () => {
  it("reads a recipe's shares from the cache", () => {
    const queryClient = new QueryClient();
    const shares = [createMockShare({ target: recipe1 })];

    queryClient.setQueryData(trpc.shareLinks.list.queryKey({ target: recipe1 }), shares);

    const { result } = renderHook(() => recipes.useShareLinksQuery(recipe1), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });

    expect(result.current.shares).toEqual(shares);
    expect(result.current.isLoading).toBe(false);
  });

  it("revokes, reactivates and deletes a share by id and version, then reads the list again", async () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const share = createMockShare({ target: recipe1 });
    const listKey = trpc.shareLinks.list.queryKey({ target: recipe1 });

    const { result } = renderHook(() => recipes.useShareLinkMutations(recipe1), {
      wrapper: createTestWrapper(queryClient),
    });

    act(() => void result.current.revokeShare(share.id, share.version));
    act(() => void result.current.reactivateShare(share.id, share.version));
    act(() => void result.current.deleteShare(share.id, share.version));

    await vi.waitFor(() => expect(sentShareWrites).toHaveLength(3));
    expect(sentShareWrites).toEqual([
      ["revoke", { id: share.id, version: share.version }],
      ["reactivate", { id: share.id, version: share.version }],
      ["delete", { id: share.id, version: share.version }],
    ]);
    await vi.waitFor(() =>
      expect(
        invalidateQueries.mock.calls.filter(
          ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(listKey)
        )
      ).toHaveLength(3)
    );
  });

  it("moderates any account's share through the admin procedures, then rereads the admin list", async () => {
    const queryClient = createTestQueryClient();
    const adminKey = trpc.shareLinks.listAdmin.queryKey();
    const { result } = renderHook(() => recipes.useAdminShareLinkMutations(), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });
    const share = createMockShare();

    for (const action of [
      result.current.revokeShare,
      result.current.reactivateShare,
      result.current.deleteShare,
    ]) {
      queryClient.setQueryData(adminKey, [share]);
      expect(await act(() => action(share.id, share.version))).toBe(true);
      expect(queryClient.getQueryState(adminKey)?.isInvalidated).toBe(true);
    }

    expect(sentShareWrites).toEqual([
      ["revokeAdmin", { id: share.id, version: share.version }],
      ["reactivateAdmin", { id: share.id, version: share.version }],
      ["deleteAdmin", { id: share.id, version: share.version }],
    ]);
  });

  it("resolves each share action once its request settled, and tells the reader one failed", async () => {
    failShareWrites.current = true;
    const platform = fakePlatformAdapter();
    const share = createMockShare({ target: recipe1 });
    const { result } = renderHook(() => recipes.useShareLinkMutations(null), {
      wrapper: createTestWrapper(createTestQueryClient(), platform),
    });

    const sent = await act(() =>
      Promise.all([
        result.current.revokeShare(share.id, share.version),
        result.current.reactivateShare(share.id, share.version),
        result.current.deleteShare(share.id, share.version),
      ])
    );

    expect(sent).toEqual([false, false, false]);
    expect(platform.showError).toHaveBeenCalledTimes(3);
  });

  it("rereads the list when a share action failed, as when its recipe was deleted elsewhere", async () => {
    failShareWrites.current = true;
    const queryClient = createTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => recipes.useShareLinkMutations(null), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });

    await act(() => result.current.revokeShare("share-gone", 1));

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: trpc.shareLinks.listMine.queryKey(),
    });
  });

  it("rereads every held recipe's share list when an inventory action failed or was stale", async () => {
    const queryClient = createTestQueryClient();
    const listKey = trpc.shareLinks.list.queryKey({ target: recipe1 });
    const { result } = renderHook(() => recipes.useShareLinkMutations(null), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });
    const reread = async (action: () => Promise<boolean>) => {
      queryClient.setQueryData(listKey, [createMockShare()]);
      await act(action);

      return queryClient.getQueryState(listKey)?.isInvalidated;
    };

    failShareWrites.current = true;
    expect(await reread(() => result.current.revokeShare("s1", 1))).toBe(true);
    failShareWrites.current = false;
    staleShareWrites.current = true;
    expect(await reread(() => result.current.deleteShare("s1", 1))).toBe(true);
  });

  it("refuses a stale share action as changed elsewhere and keeps the share", async () => {
    staleShareWrites.current = true;
    const platform = fakePlatformAdapter();
    const queryClient = createTestQueryClient();
    const removeQueries = vi.spyOn(queryClient, "removeQueries");
    const { result } = renderHook(() => recipes.useShareLinkMutations(null), {
      wrapper: createTestWrapper(queryClient, platform),
    });

    const sent = await act(() =>
      Promise.all([result.current.revokeShare("s1", 1), result.current.deleteShare("s1", 1)])
    );

    expect(sent).toEqual([false, false]);
    expect(removeQueries).not.toHaveBeenCalled();
    expect(platform.showError).toHaveBeenCalledWith(
      "common.changedElsewhere.title",
      expect.any(String)
    );
  });

  it("creates a share, toasts it and answers the share", async () => {
    const platform = fakePlatformAdapter();
    const { result } = renderHook(() => recipes.useShareLinkMutations(recipe1), {
      wrapper: createTestWrapper(createTestQueryClient(), platform),
    });

    const share = await act(() => result.current.createShare("1week"));

    expect(sentShareWrites).toEqual([["create", { target: recipe1, expiresIn: "1week" }]]);
    expect(share?.url).toBe("/share/token-1");
    expect(platform.toast.show).toHaveBeenCalledWith({
      severity: "success",
      title: "recipes.sharePanel.createSuccess",
    });
  });

  it("keeps no copy of the new link once the hook is gone", async () => {
    const queryClient = createTestQueryClient();
    const { result, unmount } = renderHook(() => recipes.useShareLinkMutations(recipe1), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });
    const held = () =>
      queryClient
        .getMutationCache()
        .getAll()
        .some((mutation) => JSON.stringify(mutation.state.data ?? null).includes("token-1"));

    await act(() => result.current.createShare("1week"));
    expect(held()).toBe(true);

    unmount();
    await waitFor(() => expect(held()).toBe(false));
  });

  it("keeps no copy of the new link once it is forgotten", async () => {
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => recipes.useShareLinkMutations(recipe1), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });
    const held = () =>
      queryClient
        .getMutationCache()
        .getAll()
        .some((mutation) => JSON.stringify(mutation.state.data ?? null).includes("token-1"));

    await act(() => result.current.createShare("1week"));
    expect(held()).toBe(true);

    act(() => result.current.forgetCreatedShare());
    await waitFor(() => expect(held()).toBe(false));
  });

  it("lists a share made while the recipe's first share read was under way, from a read begun after it", async () => {
    const queryClient = createTestQueryClient();
    const listKey = trpc.shareLinks.list.queryKey({ target: recipe1 });
    const reads: ((shares: unknown) => void)[] = [];
    const unsubscribe = new QueryObserver(queryClient, {
      queryKey: listKey,
      queryFn: () => new Promise((resolve) => reads.push(resolve)),
    }).subscribe(() => {});
    const { result } = renderHook(() => recipes.useShareLinkMutations(recipe1), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });

    await vi.waitFor(() => expect(reads).toHaveLength(1));
    await act(() => result.current.createShare());
    await act(async () => reads[0]?.([]));
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    unsubscribe();
  });

  it("tells the reader a refused share and answers null", async () => {
    refuseCreate.current = true;
    const platform = fakePlatformAdapter();
    const { result } = renderHook(() => recipes.useShareLinkMutations(recipe1), {
      wrapper: createTestWrapper(createTestQueryClient(), platform),
    });

    const share = await act(() => result.current.createShare());

    expect(share).toBeNull();
    expect(platform.showError).toHaveBeenCalledWith(expect.any(Error), "share-link-panel:create");
    expect(platform.toast.show).not.toHaveBeenCalled();
  });

  it("invalidates recipe share queries when share lifecycle events arrive", async () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const removeQueries = vi.spyOn(queryClient, "removeQueries");

    function TestComponent() {
      recipes.useShareLinkSubscription(recipe1);
      return null;
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    mountedRoots.push({ root, container });

    flushSync(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <TestComponent />
        </QueryClientProvider>
      );
    });

    // One subscription carries every share lifecycle transition.
    expect(useSubscriptionMock).toHaveBeenCalledTimes(1);

    const options = useSubscriptionMock.mock.calls[0]?.[0] as {
      onData?: (event: unknown) => void;
    };

    options.onData?.(
      trackedEvent({
        kind: "created",
        share: { type: "created", target: recipe1, shareId: "share-1", version: 1 },
      })
    );

    // Each reread waits for a cancel first, so it lands a tick later.
    await vi.waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: [["shareLinks", "list"], { input: { target: recipe1 }, type: "query" }],
      });
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: [["shareLinks", "get"], { input: { id: "share-1" }, type: "query" }],
      });
    });

    options.onData?.(
      trackedEvent({
        kind: "deleted",
        share: { type: "deleted", target: recipe1, shareId: "share-1", version: 2 },
      })
    );

    expect(removeQueries).toHaveBeenCalledWith({
      queryKey: [["shareLinks", "get"], { input: { id: "share-1" }, type: "query" }],
    });
  });
});
