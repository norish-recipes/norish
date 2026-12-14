import { useQueryClient } from "@tanstack/react-query";

import type { PantryChange } from "./pantry-merge";
import type { PantryData } from "./types";
import { useSpellingRules } from "../config";
import { editCachedReads, writeOverRead } from "../offline/write-over-read";
import { useTRPC } from "../trpc";
import { goneEntriesOf, mergePantryChange, withoutOvertaken } from "./pantry-merge";

/** The one way the Pantry's cached rows are written, so a food there is at home or run out, never
 * both, as the server keeps it. */
export function usePantryCache() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const rules = useSpellingRules();
  const queryKey = trpc.pantry.entries.queryKey();
  const rows = () => queryClient.getQueryData<PantryData>(queryKey);

  return {
    queryKey,
    held: () => rows() ?? [],
    /** Shows the Pantry as a write leaves it, unless it is not read yet. */
    show: (left: PantryData) =>
      writeOverRead(queryClient, queryKey, (prev) => prev && withoutOvertaken(left, rules)),
    /** Merges what the server said; a Pantry not read yet stays unread, and one due a reread still
     * gets it. `own` counts the writes under way that this is the answer of. */
    merge: (change: PantryChange, own = 0) => {
      const gone = goneEntriesOf(queryClient);
      const writing = queryClient.isMutating({ mutationKey: trpc.pantry.pathKey() }) > own;

      for (const id of change.removedIds ?? []) gone.add(id);
      editCachedReads<PantryData>(queryClient, { queryKey, exact: true }, (prev) =>
        withoutOvertaken(mergePantryChange(prev, change, { gone, writing }), rules)
      );
      const left = rows();
      const dropped = change.entries.some(
        ({ id, runOut }) => runOut && !gone.has(id) && !left?.some((row) => row.id === id)
      );

      // Heard out of order, only a read tells whether what is at home came before or after it.
      if (left && dropped && !writing) void queryClient.invalidateQueries({ queryKey });
    },
  };
}
