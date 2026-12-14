import { useQueryClient } from "@tanstack/react-query";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PantryChange } from "./pantry-merge";
import type { PantryData } from "./types";
import { useSpellingRules } from "../config";
import { mayRestore } from "../offline/optimistic-updates";
import { editCachedReads, writeOverRead } from "../offline/write-over-read";
import { useTRPC } from "../trpc";
import { atHomeOrRunOut, goneEntriesOf, mergePantryChange } from "./pantry-merge";

/** The one way the Pantry's cached rows are written, so a food there is at home or run out, never
 * both, as the server keeps it. */
export function usePantryCache() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const rules = useSpellingRules();
  const queryKey = trpc.pantry.entries.queryKey();

  /** `own` counts the writes under way that the change is the answer of. */
  const mergeChange = (change: PantryChange, own: number) => {
    const gone = goneEntriesOf(queryClient);
    const writing = queryClient.isMutating({ mutationKey: trpc.pantry.pathKey() }) > own;
    let dropped = false;

    for (const id of change.removedIds ?? []) gone.add(id);
    editCachedReads<PantryData>(queryClient, { queryKey, exact: true }, (prev) => {
      const merged = mergePantryChange(prev, change, { gone, writing });
      const left = atHomeOrRunOut(merged, rules);

      dropped = left !== merged;

      return left;
    });

    // Heard out of order, only a read tells which rows are left; a write under way leads to one.
    if (dropped && !writing) void queryClient.invalidateQueries({ queryKey });
  };

  return {
    queryKey,
    held: () => queryClient.getQueryData<PantryData>(queryKey) ?? [],
    /** Shows the Pantry as a write leaves it, unless it is not read yet; settled, it is read again. */
    show: (left: PantryData) =>
      writeOverRead(queryClient, queryKey, (prev) => prev && atHomeOrRunOut(left, rules)),
    /** Merges what the server announced; a Pantry not read yet stays unread, and one due a reread
     * still gets it. */
    merge: (change: PantryChange) => mergeChange(change, 0),
    /** Merges the answer to a write made here, unless the household `madeIn` has been left since. */
    mergeAnswer: (change: PantryChange, madeIn: HouseholdMark | undefined) => {
      if (mayRestore(queryClient, madeIn)) mergeChange(change, 1);
    },
  };
}
