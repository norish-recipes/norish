import { useEffect, useEffectEvent } from "react";
import { matchMutation, useQueryClient } from "@tanstack/react-query";

import type { PantryFoodSaveInput } from "@norish/shared/contracts";

import { shouldPreserveOptimisticUpdate } from "../offline/optimistic-updates";
import { useTRPC } from "../trpc";

const savesDate = ({ entries, restock }: PantryFoodSaveInput) =>
  Boolean(restock?.expiryDate) || entries.some(({ edit, used }) => !used && edit?.expiryDate);

/** A date saved here, including a queued write, as distinct from a housemate's change. */
export function usePantryDateSaved(onSave: () => void) {
  const client = useQueryClient();
  const trpc = useTRPC();
  const saved = useEffectEvent(onSave);

  useEffect(() => {
    const add = trpc.pantry.addFood.mutationKey();
    const save = trpc.pantry.saveFood.mutationKey();

    return client.getMutationCache().subscribe((event) => {
      if (event.type !== "updated") return;
      const { mutation, action } = event;

      if (
        action.type !== "success" &&
        !(action.type === "error" && shouldPreserveOptimisticUpdate(action.error))
      )
        return;
      const adding = matchMutation({ mutationKey: add }, mutation);

      if (!adding && !matchMutation({ mutationKey: save }, mutation)) return;
      const { data, variables } = mutation.state;

      if (data && typeof data === "object" && "stale" in data && data.stale) return;
      const dated = adding ? variables.payload.expiryDate : savesDate(variables.save);

      if (dated) saved();
    });
  }, [client, trpc]);
}
