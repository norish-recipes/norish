import { useEffect, useEffectEvent } from "react";
import { matchMutation, useQueryClient } from "@tanstack/react-query";

import { shouldPreserveOptimisticUpdate } from "../offline/optimistic-updates";
import { useTRPC } from "../trpc";

/** A date saved here, including a queued write, as distinct from a housemate's change. */
export function usePantryDateSaved(onSave: () => void) {
  const client = useQueryClient();
  const trpc = useTRPC();
  const saved = useEffectEvent(onSave);

  useEffect(() => {
    const add = trpc.pantry.add.mutationKey();
    const edit = trpc.pantry.edit.mutationKey();

    return client.getMutationCache().subscribe((event) => {
      if (event.type !== "updated") return;
      const { mutation, action } = event;

      if (
        action.type !== "success" &&
        !(action.type === "error" && shouldPreserveOptimisticUpdate(action.error))
      )
        return;
      const adding = matchMutation({ mutationKey: add }, mutation);

      if (!adding && !matchMutation({ mutationKey: edit }, mutation)) return;
      const { data, variables } = mutation.state;

      if (data && typeof data === "object" && "stale" in data && data.stale) return;
      const input = adding ? variables.payload : variables;

      if (input.expiryDate) saved();
    });
  }, [client, trpc]);
}
