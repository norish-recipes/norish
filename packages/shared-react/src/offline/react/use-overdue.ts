import type { QueryKey } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { REACHABILITY_DEADLINE_MS } from "../reachability";

/** Whether a read still waited for took the Reachability Deadline: what the device holds does then,
 * as while Offline, until it answers, also where it fails after that (`hasFailed`). Another `key` is
 * another read, with as long again. */
export function useOverdue(isWaiting: boolean, hasFailed = false, key = "") {
  const queryClient = useQueryClient();
  const [turn, setTurn] = useState(0);
  const wait = `${key}/${turn}`;
  const [overdueWait, setOverdueWait] = useState<string | null>(null);
  const isOver = overdueWait === wait;

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setOverdueWait(wait), REACHABILITY_DEADLINE_MS);

    return () => clearTimeout(timer);
  }, [isWaiting, wait]);

  // Answered: the next wait has as long again.
  if (isOver && !isWaiting && !hasFailed) setOverdueWait(null);

  return {
    isOverdue: isOver && (isWaiting || hasFailed),
    /** Reads it again, with as long to answer. A plain refetch would join the read that hangs. */
    readAgain: (queryKey: QueryKey) => {
      const read = { queryKey, exact: true };

      setTurn((prev) => prev + 1);
      void queryClient.cancelQueries(read).then(() => queryClient.refetchQueries(read));
    },
  };
}

/** Tells of each read waited for that takes the Reachability Deadline, by its key, each timed from
 * when it is first waited for. */
export function useOverdueReads(waiting: readonly string[], onOverdue: (key: string) => void) {
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const tell = useEffectEvent(onOverdue);

  useEffect(() => {
    const timers = timersRef.current;

    for (const [key, timer] of timers) {
      if (waiting.includes(key)) continue;
      clearTimeout(timer);
      timers.delete(key);
    }
    for (const key of waiting) {
      if (!timers.has(key))
        timers.set(
          key,
          setTimeout(() => tell(key), REACHABILITY_DEADLINE_MS)
        );
    }
  });
  useEffect(() => {
    const timers = timersRef.current;

    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);
}
