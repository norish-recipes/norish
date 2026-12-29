import type { QueryKey } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { REACHABILITY_DEADLINE_MS } from "../reachability";

/** Whether a read still waited for took the Reachability Deadline: what the device holds does then,
 * as while Offline, until it answers, also where it fails after that (`hasFailed`). */
export function useOverdue(isWaiting: boolean, hasFailed = false) {
  const queryClient = useQueryClient();
  const [turn, setTurn] = useState(0);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setIsOver(true), REACHABILITY_DEADLINE_MS);

    return () => clearTimeout(timer);
  }, [isWaiting, turn]);

  // Answered: the next wait has as long again.
  if (isOver && !isWaiting && !hasFailed) setIsOver(false);

  return {
    isOverdue: isOver && (isWaiting || hasFailed),
    /** Reads it again, with as long to answer. A plain refetch would join the read that hangs. */
    readAgain: (queryKey: QueryKey) => {
      const read = { queryKey, exact: true };

      setTurn((prev) => prev + 1);
      setIsOver(false);
      void queryClient.cancelQueries(read).then(() => queryClient.refetchQueries(read));
    },
  };
}
