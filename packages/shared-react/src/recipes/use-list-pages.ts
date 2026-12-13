import type {
  InfiniteData,
  QueryClient,
  QueryKey,
  UseInfiniteQueryOptions,
} from "@tanstack/react-query";
import { hashKey, keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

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

/** Shows this list's own answer, else the latest earlier day of it in the cache, else the rows
 * shown before: one observer reads the list, the other follows whichever key is on screen. */
export function useListPages<Page, QueryError, Key extends QueryKey, Cursor>(
  options: UseInfiniteQueryOptions<Page, QueryError, InfiniteData<Page>, Key, Cursor>
) {
  // The compiler would keep the first held key found; the cache can gain one later.
  "use no memo";

  const client = useQueryClient();
  const query = useInfiniteQuery(options);
  const held = query.data === undefined ? heldKey(client, options.queryKey) : undefined;
  const shown = useInfiniteQuery({
    ...options,
    queryKey: (held ?? options.queryKey) as Key,
    enabled: false,
    placeholderData: keepPreviousData,
  });

  return {
    dataUpdatedAt: query.dataUpdatedAt,
    error: query.error,
    isLoading: query.isLoading && shown.data === undefined,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    data: shown.data,
    isPlaceholderData: shown.isPlaceholderData,
  };
}
