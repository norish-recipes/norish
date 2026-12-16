import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PantryChange } from "./pantry-merge";
import type { PantryData } from "./types";
import { useSpellingRules } from "../config";
import { mayRestore } from "../offline/optimistic-updates";
import { editCachedReads, writeOverRead } from "../offline/write-over-read";
import { useTRPC } from "../trpc";
import { atHomeOrRunOut, goneEntriesOf, mergePantryChange } from "./pantry-merge";

/** A Pantry write on its way: the rows before it, with all the server said since, and the write
 * made again on other rows. */
export interface PantryWrite {
  before: PantryData;
  redo: (rows: PantryData) => PantryData;
}

/** Per cache, the Pantry writes on their way, oldest first. */
const writesOnTheirWay = new WeakMap<QueryClient, PantryWrite[]>();

/** The Pantry writes on their way. A write whose mutation was cleared never settles, so with no
 * Pantry mutation under way none is. */
export function writesOf(queryClient: QueryClient, mutationKey: readonly unknown[]): PantryWrite[] {
  const writes = writesOnTheirWay.get(queryClient) ?? [];

  if (queryClient.isMutating({ mutationKey }) === 0) writes.length = 0;
  writesOnTheirWay.set(queryClient, writes);

  return writes;
}

/** The one way the Pantry's cached rows are written, so a food there is at home or run out, never
 * both, as the server keeps it. */
export function usePantryCache() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const rules = useSpellingRules();
  const queryKey = trpc.pantry.entries.queryKey();
  const held = () => queryClient.getQueryData<PantryData>(queryKey) ?? [];
  const show = (left: PantryData) =>
    writeOverRead(queryClient, queryKey, (prev) => prev && atHomeOrRunOut(left, rules));
  // Read at each use: a render can be older than a cleared mutation.
  const writes = () => writesOf(queryClient, trpc.pantry.pathKey());

  /** `own` counts the writes under way that the change is the answer of. */
  const mergeChange = (change: PantryChange, own: number) => {
    const gone = goneEntriesOf(queryClient);
    const writing = queryClient.isMutating({ mutationKey: trpc.pantry.pathKey() }) > own;
    let dropped = false;

    for (const id of change.removedIds ?? []) gone.add(id);
    for (const write of writes())
      write.before = atHomeOrRunOut(
        mergePantryChange(write.before, change, { gone, writing: false }),
        rules
      );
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
    held,
    /** Shows `left` as a write leaves the Pantry, unless it is not read yet, and keeps the write
     * until it settles; settled, the Pantry is read again. */
    write: (left: PantryData, redo: PantryWrite["redo"]): PantryWrite => {
      const write = { before: held(), redo };

      writes().push(write);
      show(left);

      return write;
    },
    settle: (write: PantryWrite) => {
      const under = writes();
      const at = under.indexOf(write);

      if (at >= 0) under.splice(at, 1);
    },
    /** A refused write: the rows before it, with the writes after it made again, unless the
     * household `madeIn` has been left since. */
    refuse: (write: PantryWrite, madeIn: HouseholdMark | undefined) => {
      const under = writes();
      const at = under.indexOf(write);

      if (at < 0) return;
      under.splice(at, 1);
      if (!mayRestore(queryClient, madeIn)) return;
      let rows = write.before;

      for (const later of under.slice(at)) {
        later.before = rows;
        rows = later.redo(rows);
      }
      show(rows);
    },
    /** Merges what the server announced; a Pantry not read yet stays unread, and one due a reread
     * still gets it. */
    merge: (change: PantryChange) => mergeChange(change, 0),
    /** Merges the answer to a write made here, unless the household `madeIn` has been left since. */
    mergeAnswer: (change: PantryChange, madeIn: HouseholdMark | undefined) => {
      if (mayRestore(queryClient, madeIn)) mergeChange(change, 1);
    },
  };
}
