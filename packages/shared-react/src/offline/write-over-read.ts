import type { DataTag, QueryClient, QueryFilters, QueryKey } from "@tanstack/react-query";

function write<TData>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  update: (held: TData | undefined) => TData | undefined
): void {
  const held = queryClient.getQueryData<TData>(queryKey);

  if (held !== undefined) void queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData<TData>(queryKey, update(held));
}

/**
 * Writes `update(held)` over what is held, cancelling a read under way since it predates the write.
 * With nothing held it leaves the read alone, as cancelling a first read would leave it loading.
 */
export function writeOverRead<TData>(
  queryClient: QueryClient,
  queryKey: DataTag<QueryKey, TData, unknown>,
  update: (held: TData | undefined) => TData | undefined
): void {
  write(queryClient, queryKey, update);
}

/** `writeOverRead` at every query `filters` match. */
export function writeOverReads<TData>(
  queryClient: QueryClient,
  filters: QueryFilters,
  update: (held: TData | undefined) => TData | undefined
): void {
  for (const [queryKey] of queryClient.getQueriesData<TData>(filters)) {
    write(queryClient, queryKey, update);
  }
}

/**
 * Sets a read's data, dated `updatedAt` (now by default), still marked for a reread when it was:
 * `setQueryData` clears `isInvalidated`, and a read not shown then would mount without one.
 */
export function setKeepingReread<TData>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  data: TData,
  updatedAt?: number
): void {
  const wasInvalidated = queryClient.getQueryState(queryKey)?.isInvalidated;

  queryClient.setQueryData<TData>(
    queryKey,
    data,
    updatedAt === undefined ? undefined : { updatedAt }
  );
  if (wasInvalidated) {
    void queryClient.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
  }
}

/** Edits every cached read `filters` match in place, as of when it was read, still marked for a
 * reread when it was; a read `edit` hands back unchanged is left alone. */
export function editCachedReads<TData>(
  queryClient: QueryClient,
  filters: QueryFilters,
  edit: (held: TData, queryKey: QueryKey) => TData
): void {
  for (const [queryKey, held] of queryClient.getQueriesData<TData>(filters)) {
    if (held === undefined) continue;
    const next = edit(held, queryKey);

    if (next !== held) {
      setKeepingReread(
        queryClient,
        queryKey,
        next,
        queryClient.getQueryState(queryKey)?.dataUpdatedAt
      );
    }
  }
}
