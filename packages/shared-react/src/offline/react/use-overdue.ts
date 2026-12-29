import type { QueryKey } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { REACHABILITY_DEADLINE_MS } from "../reachability";

/** Whether a read still waited for took the Reachability Deadline: what the device holds does then,
 * as while Offline, until it answers. */
export function useOverdue(isWaiting: boolean) {
  const queryClient = useQueryClient();
  const [turn, setTurn] = useState(0);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setIsOver(true), REACHABILITY_DEADLINE_MS);

    return () => {
      clearTimeout(timer);
      setIsOver(false);
    };
  }, [isWaiting, turn]);

  return {
    isOverdue: isWaiting && isOver,
    /** Reads it again, with as long to answer. A plain refetch would join the read that hangs. */
    readAgain: (queryKey: QueryKey) => {
      const read = { queryKey, exact: true };

      setTurn((prev) => prev + 1);
      void queryClient.cancelQueries(read).then(() => queryClient.refetchQueries(read));
    },
  };
}
