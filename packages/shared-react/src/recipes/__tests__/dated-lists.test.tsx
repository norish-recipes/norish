import type { ReactNode } from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { cookbookRecipesInput, libraryListInput } from "@norish/shared/contracts/list-queries";

import { useCookbookRecipesQuery } from "../use-cookbook-recipes-query";
import { useLibraryQuery } from "../use-library-query";

const read = vi.hoisted(() => vi.fn());
const key = (path: string[], input: unknown) => [path, { input, type: "infinite" }];
function endpoint(...path: string[]) {
  return {
    queryKey: (input: unknown) => key(path, input),
    infiniteQueryOptions: (input: unknown, opts: object) => ({
      ...opts,
      queryKey: key(path, input),
      initialPageParam: 0,
      queryFn: read,
    }),
  };
}
vi.mock("../../offline/react", () => ({ useConnectivity: () => ({ isOffline: true }) }));
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    library: { list: endpoint("library", "list") },
    cookbooks: { recipes: endpoint("cookbooks", "recipes") },
  }),
}));

const page = (id: string) => ({
  items: [{ id }],
  recipes: [{ id }],
  total: 1,
  nextCursor: null as number | null,
});
const yesterday = { pantryOnly: true, today: "2026-12-12", search: "soup" };
const today = { ...yesterday, today: "2026-12-13" };

afterEach(() => {
  cleanup();
  read.mockReset();
  onlineManager.setOnline(true);
});

function useMembers(filters: typeof today) {
  return useCookbookRecipesQuery("a", filters);
}

it.each(["library", "cookbook"])(
  "holds only the same %s across midnight until today's answer",
  async (list) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const listKey = (filters: typeof today, book = "a") =>
      list === "library"
        ? key(["library", "list"], libraryListInput(filters))
        : key(["cookbooks", "recipes"], cookbookRecipesInput(book, filters));
    const cache = (filters: typeof today, id: string, updatedAt: number, book?: string) =>
      client.setQueryData(
        listKey(filters, book),
        { pages: [page(id)], pageParams: [0] },
        { updatedAt }
      );
    cache({ ...yesterday, today: "2026-12-11" }, "older", 1);
    cache(yesterday, "held", 2);
    cache({ ...yesterday, search: "other" }, "wrong", 3);
    if (list === "cookbook") cache(yesterday, "other book", 4, "b");
    client.setQueryData(
      [...listKey(yesterday), "another household"],
      { pages: [page("foreign")], pageParams: [0] },
      { updatedAt: 5 }
    );
    const pending = Promise.withResolvers<never>();
    read.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(page("fresh"));
    const useList = list === "library" ? useLibraryQuery : useMembers;
    const { result } = renderHook(
      () => {
        const query = useList(today);
        return { rows: "items" in query ? query.items : query.recipes, loading: query.isLoading };
      },
      { wrapper }
    );
    expect(result.current).toEqual({ rows: [{ id: "held" }], loading: false });
    await act(async () => {
      pending.reject(new Error("offline"));
    });
    await waitFor(() => expect(client.getQueryState(listKey(today))?.status).toBe("error"));
    expect(result.current.rows).toEqual([{ id: "held" }]);
    await act(async () => {
      await client.refetchQueries({ type: "active" });
    });
    await waitFor(() => expect(result.current.rows).toEqual([{ id: "fresh" }]));
  }
);

it.each([true, false])(
  "includes today in the query key only with the filter on (%s)",
  (pantryOnly) => {
    const client = new QueryClient();
    const filters = { ...today, pantryOnly };
    const { result } = renderHook(() => useLibraryQuery(filters, { enabled: false }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    if (pantryOnly) expect(result.current.queryKey[1]).toHaveProperty("input.today", today.today);
    else expect(result.current.queryKey[1]).not.toHaveProperty("input.today");
  }
);

function library() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const listKey = (filters: typeof today) => key(["library", "list"], libraryListInput(filters));
  const cachePages = (filters: typeof today, ...pages: ReturnType<typeof page>[]) =>
    client.setQueryData(
      listKey(filters),
      { pages, pageParams: pages.map((_, index) => index) },
      { updatedAt: 1 }
    );
  const cache = (filters: typeof today, ...ids: string[]) => cachePages(filters, ...ids.map(page));
  const open = (initialProps = today, enabled = false) =>
    renderHook((filters) => useLibraryQuery(filters, { enabled }), {
      initialProps,
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

  return { client, listKey, cache, cachePages, open };
}

it("keeps previous rows as placeholders until the new list has a held day or an answer", () => {
  const { cache, open } = library();
  const off = { ...today, pantryOnly: false };
  const search = { ...today, search: "soups" };
  cache(off, "unfiltered");
  cache({ ...search, today: yesterday.today }, "held");
  const { result, rerender } = open(off);
  rerender(today);
  expect(result.current).toMatchObject({ items: [{ id: "unfiltered" }], isPlaceholderData: true });
  act(() => {
    cache(today, "filtered");
  });
  rerender(today);
  rerender(search);
  expect(result.current).toMatchObject({ items: [{ id: "held" }], isPlaceholderData: false });
});

it.each([
  { network: "offline", openedOn: yesterday },
  { network: "offline", openedOn: today },
  { network: "pending", openedOn: yesterday },
  { network: "pending", openedOn: today },
])(
  "keeps the held day's rows across a search change ($network, opened on $openedOn.today)",
  ({ network, openedOn }) => {
    onlineManager.setOnline(network !== "offline");
    read.mockReturnValue(new Promise(() => undefined));
    const { cache, open } = library();
    cache(yesterday, "held");
    const { result, rerender } = open(openedOn, true);
    rerender(today);
    expect(result.current).toMatchObject({ items: [{ id: "held" }], isPlaceholderData: false });
    rerender({ ...today, search: "soups" });
    expect(result.current).toMatchObject({
      items: [{ id: "held" }],
      isPlaceholderData: true,
      isLoading: false,
    });
  }
);

it("shows the held day over unrelated previous rows when the filter turns on offline", () => {
  onlineManager.setOnline(false);
  const { cache, open } = library();
  const off = { ...today, pantryOnly: false };
  cache(off, "unfiltered");
  cache(yesterday, "held");
  const { result, rerender } = open(off, true);
  rerender(today);
  expect(result.current).toMatchObject({ items: [{ id: "held" }], isPlaceholderData: false });
  rerender({ ...today, search: "soups" });
  expect(result.current).toMatchObject({ items: [{ id: "held" }], isPlaceholderData: true });
  rerender(off);
  expect(result.current).toMatchObject({ items: [{ id: "unfiltered" }], isPlaceholderData: false });
});

it("finds a held day that lands in the cache while today's read waits", () => {
  onlineManager.setOnline(false);
  const { cache, open } = library();
  const { result, rerender } = open(today, true);
  cache(yesterday, "held");
  rerender(today);
  expect(result.current.items).toEqual([{ id: "held" }]);
});

const more = (id: string) => ({ ...page(id), nextCursor: 1 });
const empty = { ...page("none"), items: [], total: 0 };
const pending = () => new Promise(() => undefined);

it.each([
  { state: "answered with rows", answer: () => more("fresh"), held: true, shows: "fresh" },
  { state: "answered empty", answer: () => empty, held: true, shows: undefined },
  { state: "pending with a held day", answer: pending, held: true, shows: "held" },
  {
    state: "failed with a held day",
    answer: () => Promise.reject(new Error("down")),
    held: true,
    status: "error",
    shows: "held",
  },
  { state: "pending with previous rows", answer: pending, previous: true, shows: "previous" },
  { state: "pending with nothing cached", answer: pending, shows: undefined, isLoading: true },
])("shows today, else the held day, else the previous rows: $state", async (row) => {
  const { answer, held, previous, shows, isLoading = false } = row;
  const { client, cachePages, listKey, open } = library();
  const off = { ...today, pantryOnly: false };
  if (held) cachePages(yesterday, more("held"));
  if (previous) cachePages(off, more("previous"));
  read.mockImplementation(answer);
  const { result, rerender } = open(previous ? off : today, true);
  rerender(today);
  if (answer !== pending)
    await waitFor(() =>
      expect(client.getQueryState(listKey(today))?.status).toBe(row.status ?? "success")
    );
  await waitFor(() =>
    expect(result.current).toMatchObject({
      items: shows ? [{ id: shows }] : [],
      isPlaceholderData: previous ?? false,
      hasMore: shows === "fresh",
      isLoading,
    })
  );
});

it("holds the latest earlier day when cache writes tie", () => {
  const { cache, open } = library();
  const older = { ...today, today: "2026-12-11" };
  cache(older, "older", "second page");
  cache(yesterday, "latest");
  cache({ ...today, today: "2026-12-14" }, "future");
  const { result, rerender } = open(older);
  rerender(today);
  expect(result.current).toMatchObject({ items: [{ id: "latest" }], isPlaceholderData: false });
});

it("reflects removals from the held cookbook without paging into today", async () => {
  const client = new QueryClient();
  client.setQueryData(key(["cookbooks", "recipes"], cookbookRecipesInput("a", yesterday)), {
    pages: [{ ...page("removed"), nextCursor: 1 }],
    pageParams: [0],
  });
  const { result } = renderHook(() => useCookbookRecipesQuery("a", today, { enabled: false }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  expect(result.current.recipes).toEqual([{ id: "removed" }]);
  expect(result.current.hasMore).toBe(false);
  act(() => result.current.removeMember("removed"));
  await waitFor(() => expect(result.current.recipes).toEqual([]));
});
