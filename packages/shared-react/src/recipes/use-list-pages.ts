import type {
  InfiniteData,
  QueryClient,
  QueryKey,
  UseInfiniteQueryOptions,
} from "@tanstack/react-query";
import { hashKey, useInfiniteQuery, useQueries, useQueryClient } from "@tanstack/react-query";

function datedList([path, options, ...scope]: QueryKey) {
  const details = options as { input?: { today?: string } } | undefined;
  const day = details?.input?.today;

  if (!day) return undefined;

  return {
    day,
    list: hashKey([path, { ...details, input: { ...details.input, today: undefined } }, ...scope]),
  };
}

function heldKey(client: QueryClient, key: QueryKey) {
  const current = datedList(key);

  if (!current) return undefined;

  let latest: QueryKey | undefined;
  let latestDay = "";

  for (const query of client.getQueryCache().findAll({ queryKey: [key[0]] })) {
    if (query.state.data === undefined) continue;
    const candidate = datedList(query.queryKey);

    if (
      candidate?.list === current.list &&
      candidate.day < current.day &&
      candidate.day > latestDay
    ) {
      latest = query.queryKey;
      latestDay = candidate.day;
    }
  }

  return latest;
}

/** A dated list can use another day's answer from this reader's cache until its own arrives. */
export function useListPages<Page, QueryError, Key extends QueryKey, Cursor>(
  options: UseInfiniteQueryOptions<Page, QueryError, InfiniteData<Page>, Key, Cursor>
) {
  const client = useQueryClient();
  const key = options.queryKey;
  const today = datedList(key)?.day;
  const query = useInfiniteQuery({
    ...options,
    placeholderData: (previous, source) => {
      const day = source && datedList(source.queryKey)?.day;

      return day && today && day !== today ? undefined : previous;
    },
  });
  const held = query.data === undefined ? heldKey(client, key) : undefined;
  const [cached] = useQueries<{ queryFnData: InfiniteData<Page> }[]>({
    queries: held ? [{ queryKey: held, enabled: false }] : [],
  });
  const data = query.data ?? cached?.data;

  return {
    dataUpdatedAt: query.dataUpdatedAt,
    error: query.error,
    isLoading: query.isLoading && data === undefined,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    data,
    isPlaceholderData: query.isPlaceholderData,
  };
}
