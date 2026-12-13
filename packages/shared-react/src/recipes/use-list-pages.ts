import type { InfiniteData, QueryKey, UseInfiniteQueryOptions } from "@tanstack/react-query";
import { hashKey, keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

function datedList([path, options, ...scope]: QueryKey) {
  const details = options as { input?: { today?: string } } | undefined;

  if (!details?.input?.today) return undefined;

  return hashKey([path, { ...details, input: { ...details.input, today: undefined } }, ...scope]);
}

/** A dated list can use another day's answer from this reader's cache until its own arrives. */
export function useListPages<Page, QueryError, Key extends QueryKey, Cursor>(
  options: UseInfiniteQueryOptions<Page, QueryError, InfiniteData<Page>, Key, Cursor>
) {
  const client = useQueryClient();
  const key = options.queryKey;
  const list = datedList(key);
  const current = hashKey(key);

  function lastRead() {
    if (!list) return undefined;
    const latest = client
      .getQueryCache()
      .findAll({
        queryKey: [key[0]],
        predicate: (query) =>
          query.state.data !== undefined &&
          query.queryHash !== current &&
          datedList(query.queryKey) === list,
      })
      .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0];

    return latest?.state.data as InfiniteData<Page, Cursor> | undefined;
  }

  const query = useInfiniteQuery({
    ...options,
    placeholderData: list ? lastRead : keepPreviousData,
  });

  // TanStack drops placeholders on error. Keep a matching day visible even if the read failed.
  return {
    dataUpdatedAt: query.dataUpdatedAt,
    error: query.error,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    data: query.data ?? (query.isError ? lastRead() : undefined),
    // A matching day is already filtered, so it can pass the first-read gate.
    isPlaceholderData: !list && query.isPlaceholderData,
  };
}
