/**
 * A cookbook event carries the stored row alone (no member count, cover or titles, which are each
 * reader's own), so a held summary keeps its members and the cookbook's own reads are reread.
 */

import { act } from "react";
import { QueryClient } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createTRPCClient } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CookbookSummaryDTO } from "@norish/shared/contracts";
import type { AppRouter } from "@norish/trpc/client";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";

import { trackedEvent } from "../../../__tests__/realtime/tracked-event";
import { useCookbooksSubscription } from "../use-cookbooks-subscription";

const useSubscriptionMock = vi.hoisted(() => vi.fn());
const proxy = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("@trpc/tanstack-react-query", async () => ({
  ...(await vi.importActual<typeof import("@trpc/tanstack-react-query")>(
    "@trpc/tanstack-react-query"
  )),
  useSubscription: useSubscriptionMock,
}));
vi.mock("../../trpc", () => ({ useTRPC: () => proxy.current }));

let queryClient: QueryClient;
let trpc: ReturnType<typeof createTRPCOptionsProxy<AppRouter>>;
let rendered: ReturnType<typeof renderHook>;

const row = {
  id: "c1",
  userId: "u1",
  householdId: "h1",
  title: "Sunday roasts",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  version: 1,
  image: null,
};
const summary: CookbookSummaryDTO = {
  ...row,
  memberCount: 3,
  coverImages: ["/a.jpg", "/b.jpg"],
  memberTitles: ["Stew", "Pie"],
  memberTags: [],
  totalMinutes: null,
  minServings: null,
} as CookbookSummaryDTO;

const libraryKey = () => trpc.library.list.infiniteQueryOptions({ type: "all" }).queryKey;

function emit(path: string, payload: unknown) {
  const options = useSubscriptionMock.mock.calls
    .map(([options]) => options as { queryKey: [string[]]; onData: (data: unknown) => void })
    .findLast((opts) => opts.queryKey[0].join(".") === path);

  act(() => options?.onData(trackedEvent(payload)));
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  trpc = createTRPCOptionsProxy<AppRouter>({
    client: createTRPCClient<AppRouter>({ links: [() => () => observable(() => () => undefined)] }),
    queryClient,
  });
  proxy.current = trpc;
  queryClient.setQueryData(libraryKey(), {
    pages: [{ items: [{ kind: "cookbook", cookbook: summary }], total: 1, nextCursor: null }],
    pageParams: [0],
  });
  queryClient.setQueryData(trpc.cookbooks.get.queryKey({ id: "c1" }), summary);
  rendered = renderHook(() => useCookbooksSubscription(), {
    wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
  });
});

afterEach(() => {
  rendered.unmount();
  queryClient.clear();
});

describe("a cookbook's update, the row alone", () => {
  it("renames the held card and keeps its members' count, cover and titles", () => {
    emit("cookbooks.onUpdated", { cookbook: { ...row, title: "Roasts", version: 2 } });

    expect(queryClient.getQueryData(libraryKey())).toMatchObject({
      pages: [{ items: [{ cookbook: { ...summary, title: "Roasts", version: 2 } }] }],
    });
  });

  it("rereads the cookbook's own page, whose members each reader reads for itself", () => {
    emit("cookbooks.onUpdated", { cookbook: { ...row, title: "Roasts", version: 2 } });

    expect(
      queryClient.getQueryState(trpc.cookbooks.get.queryKey({ id: "c1" }))?.isInvalidated
    ).toBe(true);
  });
});
