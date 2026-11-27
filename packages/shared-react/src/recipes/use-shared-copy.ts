"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { PublicSharedViewDTO, SavedCopyDto } from "@norish/shared/contracts";

import { usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { sharedViewInput, useSharedViewQuery } from "./use-shared-view-query";

/** Per kind, under `recipes.savedCopy`: the button's Save and Open, and what a failed save says
 * (only that it did not happen). */
const WORDS = {
  recipe: { save: "save", open: "open", notSaved: "notSaved" },
  cookbook: { save: "saveCookbook", open: "open", notSaved: "cookbookNotSaved" },
  plannedRecipe: { save: "addToPlan", open: "openPlan", notSaved: "notPlanned" },
} as const satisfies Record<SavedCopyDto["kind"], Record<"save" | "open" | "notSaved", string>>;

/** A Share Link page's one action for a signed-in reader from another household: Save (a planned
 * recipe's: Add to plan), or Open the household's copy. `available` is false for everyone else. */
export function useSharedCopy(token: string, recipeId: string | null = null) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { showError, toast } = usePlatform();
  const { view } = useSharedViewQuery(token, recipeId);
  const input = sharedViewInput(token, recipeId);
  const kind: SavedCopyDto["kind"] = view?.kind ?? "recipe";
  // Saving needs the server: no optimistic copy, and the Outbox never queues it.
  const { mutate, isPending } = useMutation(
    trpc.shareLinks.save.mutationOptions({
      onSuccess: (saved) =>
        queryClient.setQueryData<PublicSharedViewDTO>(
          trpc.shareLinks.getShared.queryKey(input),
          (old) => old && { ...old, copy: { saved } }
        ),
      onError: () =>
        toast.show({
          severity: "danger",
          title: toast.translate(`recipes.savedCopy.${WORDS[kind].notSaved}`),
        }),
    })
  );

  const [isOpening, setOpening] = useState(false);

  // Re-read first: the copy may have been deleted since, and the pill then offers Save again.
  const open = async (go: (saved: SavedCopyDto) => void) => {
    if (isOpening) return;
    setOpening(true);
    await queryClient
      .query({ ...trpc.shareLinks.getShared.queryOptions(input), staleTime: 0 })
      .then((fresh) => {
        if (fresh.copy?.saved) go(fresh.copy.saved);
      })
      .catch((error: unknown) => showError(error, "share-link:open"))
      .finally(() => setOpening(false));
  };

  return {
    available: Boolean(view?.copy),
    kind,
    /** The button's words for this kind, under `recipes.savedCopy`. */
    words: WORDS[kind],
    /** The household's copy once it has one. */
    saved: view?.copy?.saved ?? null,
    save: () => mutate(input),
    open,
    isPending: isPending || isOpening,
  };
}
