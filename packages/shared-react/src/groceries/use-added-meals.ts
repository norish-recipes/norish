import { useState } from "react";
import { useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";

import { useConnectivity } from "../offline/react/connectivity";
import { useQueuedInputs } from "../offline/react/queue-context";
import { useOverdue } from "../offline/react/use-overdue";
import { editCachedReads } from "../offline/write-over-read";
import { useToday } from "../reader";
import { useTRPC } from "../trpc";

/** The Planned Meals these rows of a `groceries.create` are for. */
export const mealsOf = (rows: unknown): string[] =>
  Array.isArray(rows)
    ? rows.flatMap((row: { plannedMeal?: { id: string } | null }) => row.plannedMeal?.id ?? [])
    : [];

/** These meals count as added for from now on, until read again; a read that began before would miss
 * them. */
export function useNoteAddedMeals() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  return (mealIds: string[]) => {
    if (mealIds.length === 0) return;
    const addedMeals = { queryKey: trpc.groceries.addedMeals.pathKey() };

    void queryClient.cancelQueries(addedMeals);
    editCachedReads<string[]>(queryClient, addedMeals, (held) => [
      ...new Set([...held, ...mealIds]),
    ]);
    void queryClient.invalidateQueries(addedMeals);
  };
}

/** The Planned Meals from today on that groceries were added for, as read since this mounted: an add
 * of this device counts from when it is made, sent or Queued. */
export function useAddedMeals(wasReady: boolean) {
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
  const noteAdded = useNoteAddedMeals();
  // Sent, the server's next answer has it; discarded, that answer hasn't.
  const queued = useQueuedInputs("groceries.create", (inputs) =>
    noteAdded(inputs.flatMap(mealsOf))
  );
  // An answer held from before misses what was added since.
  const isFresh = read.dataUpdatedAt >= openedAt;
  // Paused, it is still to come.
  const isAsking = read.fetchStatus !== "idle" || !read.isError;
  const { isOverdue, readAgain } = useOverdue(
    !isFresh && !isOffline && isAsking,
    !isFresh && read.isError,
    today
  );
  const isRead = isFresh || isOffline || wasReady || (isOverdue && read.data !== undefined);
  const isFailed = !isRead && (isOverdue || !isAsking);

  return {
    ids: new Set([...(read.data ?? []), ...sending.flat(), ...(queued ?? []).flatMap(mealsOf)]),
    isLoading: queued === undefined || (!isRead && !isFailed),
    isFailed,
    retry: () => readAgain(trpc.groceries.addedMeals.queryKey({ from: today })),
  };
}
