import { useState } from "react";
import { useMutationState, useQuery } from "@tanstack/react-query";

import { useConnectivity } from "../offline/react/connectivity";
import { useQueuedInputs } from "../offline/react/queue-context";
import { useToday } from "../reader";
import { useTRPC } from "../trpc";

/** The Planned Meals these rows of a `groceries.create` are for. */
export const mealsOf = (rows: unknown): string[] =>
  Array.isArray(rows)
    ? rows.flatMap((row: { plannedMeal?: { id: string } | null }) => row.plannedMeal?.id ?? [])
    : [];

/** The Planned Meals from today on that groceries were added for, as read since this mounted: an add
 * of this device counts from when it is made, sent or Queued. */
export function useAddedMeals() {
  const trpc = useTRPC();
  const today = useToday();
  const { isOffline } = useConnectivity();
  const [openedAt] = useState(() => Date.now());
  const read = useQuery({
    ...trpc.groceries.addedMeals.queryOptions({ from: today }),
    staleTime: 0,
  });
  const sending = useMutationState({
    filters: { mutationKey: trpc.groceries.create.mutationKey(), status: "pending" },
    select: (mutation) => mealsOf(mutation.state.variables),
  });
  const queued = useQueuedInputs("groceries.create");
  // An answer held from before misses what was added since.
  const isRead = read.dataUpdatedAt >= openedAt || isOffline;
  const isFailed = !isRead && read.isError && !read.isFetching;

  return {
    ids: new Set([...(read.data ?? []), ...sending.flat(), ...(queued ?? []).flatMap(mealsOf)]),
    isLoading: queued === undefined || (!isRead && !isFailed),
    isFailed,
    retry: () => void read.refetch(),
  };
}
