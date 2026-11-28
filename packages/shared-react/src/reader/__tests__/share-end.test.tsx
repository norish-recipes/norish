/**
 * A share that ends, runs out or leaves with a household change takes its recipes and cookbooks
 * out of every cached read, at the next permissions the client knows, the server's or its clock's.
 */

import { act } from "react";
import {
  dehydrate,
  hashKey,
  onlineManager,
  partialMatchKey,
  QueryClient,
} from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createTRPCClient } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@norish/trpc/client";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";

import { rereadSharedView, rereadShares, usePermissionsSubscription } from "../use-permissions";

const proxy = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("@trpc/tanstack-react-query", async () => ({
  ...(await vi.importActual<typeof import("@trpc/tanstack-react-query")>(
    "@trpc/tanstack-react-query"
  )),
  useSubscription: vi.fn(),
}));
vi.mock("../../trpc", () => ({ useTRPC: () => proxy.current }));

const OURS = "ours";
const SMITHS = "smiths";
const smiths = (expiresAt: Date | null = null) => ({ id: SMITHS, name: "The Smiths", expiresAt });
const permissions = (
  recipeSharers: ReturnType<typeof smiths>[],
  planSharers: ReturnType<typeof smiths>[] = []
) => ({
  recipePolicy: { view: "household", edit: "household", delete: "household" },
  isAIEnabled: false,
  canDrawImages: false,
  householdId: OURS,
  recipeSharers,
  planSharers,
  isServerAdmin: false,
});

const recipe = (id: string, householdId: string) => ({ id, householdId, name: id });
const cookbook = (id: string, householdId: string) => ({ id, householdId, title: id });
const pages = <T,>(key: string, rows: T[]) => ({
  pageParams: [0],
  pages: [{ [key]: rows, total: rows.length, nextCursor: null }],
});

let queryClient: QueryClient;
let trpc: ReturnType<typeof createTRPCOptionsProxy<AppRouter>>;
let answer: () => unknown;

/** Every read that can hold the Smiths' Stew or their cookbook, beside the reader's own Soup. */
function keys() {
  return {
    library: trpc.library.list.infiniteQueryOptions({ type: "all" }).queryKey,
    libraryFiltered: trpc.library.list.infiniteQueryOptions({ type: "recipes", tags: ["Hearty"] })
      .queryKey,
    pickable: trpc.recipes.list.infiniteQueryOptions({}).queryKey,
    members: trpc.cookbooks.recipes.infiniteQueryOptions({ cookbookId: "smiths-book" }).queryKey,
    memberIds: trpc.cookbooks.memberIds.queryKey({ cookbookId: "smiths-book" }),
    forStew: trpc.cookbooks.forRecipe.queryKey({ recipeId: "stew" }),
    stew: trpc.recipes.get.queryKey({ id: "stew" }),
    soup: trpc.recipes.get.queryKey({ id: "soup" }),
    book: trpc.cookbooks.get.queryKey({ id: "smiths-book" }),
  };
}

function seed() {
  const k = keys();
  const items = [
    { kind: "recipe", recipe: recipe("soup", OURS) },
    { kind: "recipe", recipe: recipe("stew", SMITHS) },
    { kind: "cookbook", cookbook: cookbook("smiths-book", SMITHS) },
  ];

  queryClient.setQueryData(k.library, pages("items", items));
  queryClient.setQueryData(k.libraryFiltered, pages("items", items.slice(0, 2)));
  queryClient.setQueryData(k.pickable, pages("recipes", [recipe("soup", OURS)]));
  queryClient.setQueryData(k.members, pages("recipes", [recipe("stew", SMITHS)]));
  queryClient.setQueryData(k.memberIds, ["stew"]);
  queryClient.setQueryData(k.forStew, [cookbook("smiths-book", SMITHS)]);
  queryClient.setQueryData(k.stew, recipe("stew", SMITHS));
  queryClient.setQueryData(k.soup, recipe("soup", OURS));
  queryClient.setQueryData(k.book, cookbook("smiths-book", SMITHS));
}

/** Whether any cached read still holds the Smiths' recipe or cookbook. */
const holdsTheSmiths = () =>
  queryClient
    .getQueryCache()
    .findAll()
    .filter((query) => query.queryKey[0] !== trpc.permissions.get.pathKey()[0])
    .some((query) => /stew|smiths-book/.test(JSON.stringify(query.state.data ?? null)));

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  answer = () => permissions([]);
  trpc = createTRPCOptionsProxy<AppRouter>({
    client: createTRPCClient<AppRouter>({
      links: [
        () =>
          ({ op }) =>
            observable((observer) => {
              if (op.path !== "permissions.get") return () => undefined;
              try {
                observer.next({ result: { type: "data", data: answer() } });
                observer.complete();
              } catch (error) {
                observer.error(error as never);
              }

              return () => undefined;
            }),
      ],
    }),
    queryClient,
  });
  proxy.current = trpc;
});

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe("rereadShares", () => {
  it("takes an ended share's recipes and cookbooks out of every cached read", async () => {
    queryClient.setQueryData(trpc.permissions.get.queryKey(), permissions([smiths()]));
    seed();

    await rereadShares(queryClient, trpc);

    expect(holdsTheSmiths()).toBe(false);
    expect(queryClient.getQueryData(keys().soup)).toEqual(recipe("soup", OURS));
    expect(queryClient.getQueryData(keys().library)).toMatchObject({
      pages: [{ items: [{ recipe: { id: "soup" } }] }],
    });
  });

  it("ends an expired share by its clock when the server can't be asked", async () => {
    queryClient.setQueryData(
      trpc.permissions.get.queryKey(),
      permissions([smiths(new Date(Date.now() - 1000))])
    );
    answer = () => {
      throw new Error("offline");
    };
    seed();

    await rereadShares(queryClient, trpc);

    expect(holdsTheSmiths()).toBe(false);
  });

  it("keeps a live share's recipes", async () => {
    answer = () => permissions([smiths()]);
    seed();

    await rereadShares(queryClient, trpc);

    expect(queryClient.getQueryData(keys().stew)).toEqual(recipe("stew", SMITHS));
  });
});

describe("rereadSharedView", () => {
  it("drops every row seen through a share that still stands, held or persisted", async () => {
    // The Stew's Owner left the Smiths, who still share: its cached rows still name them.
    queryClient.setQueryData(trpc.permissions.get.queryKey(), permissions([smiths()]));
    answer = () => permissions([smiths()]);
    seed();

    await rereadSharedView(queryClient, trpc);

    expect(holdsTheSmiths()).toBe(false);
    expect(JSON.stringify(dehydrate(queryClient).queries)).not.toMatch(/stew|smiths-book/);
    expect(queryClient.getQueryData(keys().soup)).toEqual(recipe("soup", OURS));
  });
});

describe("a meal plan share's end", () => {
  const WEEK = { startISO: "2026-12-01", endISO: "2026-12-07" };
  const entry = (id: string, householdId: string, recipeId: string | null = null) => ({
    id,
    householdId,
    joinedHouseholdId: null,
    date: "2026-12-02",
    slot: "Dinner",
    sortOrder: 0,
    itemType: recipeId ? "recipe" : "note",
    recipeId,
  });
  const ranges = () => ({
    own: trpc.calendar.listItems.queryKey(WEEK),
    both: trpc.calendar.listItems.queryKey({ ...WEEK, plan: "all" }),
    theirs: trpc.calendar.listItems.queryKey({ ...WEEK, plan: { householdId: SMITHS } }),
  });
  const seedPlans = () => {
    const r = ranges();

    queryClient.setQueryData(r.own, [entry("ours-1", OURS)]);
    queryClient.setQueryData(r.both, [entry("ours-1", OURS), entry("smiths-1", SMITHS, "stew")]);
    queryClient.setQueryData(r.theirs, [entry("smiths-1", SMITHS, "stew")]);
    queryClient.setQueryData(keys().stew, recipe("stew", SMITHS));
  };
  // The Smiths' Pie, opened once from their plan, whose entry is gone.
  const pieKey = () => trpc.recipes.get.queryKey({ id: "pie" });
  /** Whether a list, search or cookbook read still holds the Smiths' Stew. */
  const listsStew = () =>
    queryClient
      .getQueryCache()
      .findAll()
      .filter((query) => query.queryHash !== hashKey(keys().stew))
      .filter((query) => query.queryKey[0] !== trpc.permissions.get.pathKey()[0])
      .filter((query) => !partialMatchKey(query.queryKey, trpc.calendar.pathKey()))
      .some((query) => /"stew"/.test(JSON.stringify(query.state.data ?? null)));

  it("keeps the shared plan's entries and its recipes while the share is live", async () => {
    answer = () => permissions([], [smiths()]);
    seedPlans();

    await rereadShares(queryClient, trpc);

    expect(queryClient.getQueryData(ranges().both)).toHaveLength(2);
    expect(queryClient.getQueryData(ranges().theirs)).toHaveLength(1);
    expect(queryClient.getQueryData(keys().stew)).toEqual(recipe("stew", SMITHS));
  });

  it("takes the plan's entries out of every range of every plan, and its recipes", async () => {
    queryClient.setQueryData(trpc.permissions.get.queryKey(), permissions([], [smiths()]));
    seedPlans();

    await rereadShares(queryClient, trpc);

    expect(queryClient.getQueryData(ranges().own)).toEqual([entry("ours-1", OURS)]);
    expect(queryClient.getQueryData(ranges().both)).toEqual([entry("ours-1", OURS)]);
    expect(queryClient.getQueryData(ranges().theirs)).toBeUndefined();
    expect(holdsTheSmiths()).toBe(false);
  });

  it("keeps a plan-only recipe in its own reads only, while an entry names it", async () => {
    queryClient.setQueryData(trpc.permissions.get.queryKey(), permissions([smiths()], [smiths()]));
    answer = () => permissions([], [smiths()]);
    seed();
    seedPlans();
    queryClient.setQueryData(pieKey(), recipe("pie", SMITHS));

    await rereadShares(queryClient, trpc);

    expect(listsStew()).toBe(false);
    expect(queryClient.getQueryData(keys().book)).toBeUndefined();
    expect(queryClient.getQueryData(keys().stew)).toEqual(recipe("stew", SMITHS));
    expect(queryClient.getQueryData(pieKey())).toBeUndefined();
  });

  it("takes another household's entries out once the reader's household changed", async () => {
    answer = () => ({ ...permissions([], []), householdId: "new-household" });
    seedPlans();

    await rereadShares(queryClient, trpc);

    expect(queryClient.getQueryData(ranges().own)).toEqual([]);
  });
});

describe("usePermissionsSubscription", () => {
  const mount = () =>
    renderHook(() => usePermissionsSubscription(), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });

  it("cleans a cache restored with a share that ran out while the app was closed", async () => {
    queryClient.setQueryData(
      trpc.permissions.get.queryKey(),
      permissions([smiths(new Date(Date.now() - 1000))])
    );
    seed();

    mount();

    await waitFor(() => expect(holdsTheSmiths()).toBe(false));
  });

  it("cleans the cache once fresh permissions no longer name the sharer", async () => {
    queryClient.setQueryData(trpc.permissions.get.queryKey(), permissions([smiths()]));
    seed();
    mount();
    await act(async () => undefined);

    expect(holdsTheSmiths()).toBe(true);

    await act(async () => {
      queryClient.setQueryData(trpc.permissions.get.queryKey(), permissions([]));
    });

    await waitFor(() => expect(holdsTheSmiths()).toBe(false));
  });

  it("cleans a restored cache whose recipe share ran out while the plan share stays", async () => {
    queryClient.setQueryData(
      trpc.permissions.get.queryKey(),
      permissions([smiths(new Date(Date.now() - 1000))], [smiths()])
    );
    onlineManager.setOnline(false);
    seed();
    queryClient.setQueryData(
      trpc.calendar.listItems.queryKey({
        startISO: "2026-12-01",
        endISO: "2026-12-07",
        plan: { householdId: SMITHS },
      }),
      [{ id: "smiths-1", householdId: SMITHS, itemType: "recipe", recipeId: "stew" }]
    );
    queryClient.setQueryData(trpc.recipes.get.queryKey({ id: "pie" }), recipe("pie", SMITHS));

    mount();

    await waitFor(() =>
      expect(queryClient.getQueryData(trpc.recipes.get.queryKey({ id: "pie" }))).toBeUndefined()
    );
    expect(queryClient.getQueryData(keys().library)).toMatchObject({
      pages: [{ items: [{ recipe: { id: "soup" } }] }],
    });
    expect(queryClient.getQueryData(keys().members)).toBeUndefined();
    expect(queryClient.getQueryData(keys().stew)).toEqual(recipe("stew", SMITHS));
  });

  it("hides nothing of a live share on a device whose clock runs two days ahead", async () => {
    const DAY = 24 * 60 * 60 * 1000;
    const serverNow = Date.now();

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(serverNow + 2 * DAY);
    answer = () => permissions([smiths(new Date(serverNow + DAY))]);
    queryClient.setQueryData(trpc.permissions.get.queryKey(), answer());
    seed();
    mount();
    // Past one reread, short of the cache dropping unwatched reads.
    await act(async () => vi.advanceTimersByTimeAsync(3 * 60_000));

    expect(holdsTheSmiths()).toBe(true);
  });

  it("ends a share Offline past its expiry, and stays clean once the server says it ended", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    queryClient.setQueryData(
      trpc.permissions.get.queryKey(),
      permissions([smiths(new Date(Date.now() + 60_000))])
    );
    answer = () => {
      throw new Error("offline");
    };
    seed();
    mount();
    await act(async () => vi.advanceTimersByTimeAsync(62_000));

    expect(holdsTheSmiths()).toBe(false);

    // Back online, a read held from before the end, then the server's word that it ended.
    vi.useRealTimers();
    answer = () => permissions([]);
    seed();
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: trpc.permissions.get.queryKey() });
    });

    await waitFor(() => expect(holdsTheSmiths()).toBe(false));
    expect(queryClient.getQueryData(trpc.permissions.get.queryKey())).toMatchObject({
      recipeSharers: [],
    });
  });

  it("hides a share's recipes at its expiry, Offline too", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    queryClient.setQueryData(
      trpc.permissions.get.queryKey(),
      permissions([smiths(new Date(Date.now() + 60_000))])
    );
    answer = () => {
      throw new Error("offline");
    };
    seed();
    mount();
    await act(async () => undefined);

    expect(holdsTheSmiths()).toBe(true);

    await act(async () => vi.advanceTimersByTimeAsync(62_000));

    expect(holdsTheSmiths()).toBe(false);
  });
});
