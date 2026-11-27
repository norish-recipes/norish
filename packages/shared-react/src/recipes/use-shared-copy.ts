"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { PublicSharedViewDTO, SavedCopyDto } from "@norish/shared/contracts";

import { usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { sharedViewInput, useSharedViewQuery } from "./use-shared-view-query";

/** A Share Link page's one action for a signed-in reader from another household: Save, or Open
 * the household's copy. `available` is false for everyone else. */
export function useSharedCopy(token: string, recipeId: string | null = null) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = usePlatform();
  const { view } = useSharedViewQuery(token, recipeId);
  const input = sharedViewInput(token, recipeId);
  const copy = view && "copy" in view ? view.copy : null;
  const kind: SavedCopyDto["kind"] = view?.kind === "cookbook" ? "cookbook" : "recipe";
  // Saving needs the server: no optimistic copy, and the Outbox never queues it.
  const { mutate, isPending } = useMutation(
    trpc.shareLinks.save.mutationOptions({
      onSuccess: (saved) =>
        queryClient.setQueryData<PublicSharedViewDTO>(
          trpc.shareLinks.getShared.queryKey(input),
          (old) => (old && "copy" in old ? { ...old, copy: { id: saved.id } } : old)
        ),
      onError: () =>
        toast.show({
          severity: "danger",
          title: toast.translate(
            kind === "cookbook"
              ? "recipes.savedCopy.cookbookNotSaved"
              : "recipes.savedCopy.notSaved"
          ),
        }),
    })
  );

  return {
    available: copy !== null,
    kind,
    /** The household's copy once it has one. */
    saved: copy?.id ? { kind, id: copy.id } : null,
    save: () => mutate(input),
    isSaving: isPending,
  };
}
