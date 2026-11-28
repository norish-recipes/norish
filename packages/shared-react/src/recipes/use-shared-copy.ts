"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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

/** Open copy, after a re-read: the copy may have been deleted since, and Save is offered again. */
function useOpenCopy(
  reread: () => Promise<SavedCopyDto | null | undefined>,
  showError: (error: unknown, context: string) => void
) {
  const [isOpening, setOpening] = useState(false);

  return {
    isOpening,
    open: async (go: (saved: SavedCopyDto) => void) => {
      if (isOpening) return;
      setOpening(true);
      await reread()
        .then((saved) => {
          if (saved) go(saved);
        })
        .catch((error: unknown) => showError(error, "shared-copy:open"))
        .finally(() => setOpening(false));
    },
  };
}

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

  const { open, isOpening } = useOpenCopy(
    async () =>
      (await queryClient.query({ ...trpc.shareLinks.getShared.queryOptions(input), staleTime: 0 }))
        .copy?.saved,
    showError
  );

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

/** A recipe or cookbook page's Save, or Open copy, while the reader views it only through a
 * Household Share (`shared`); `available` is false for anything the reader may use. */
export function useHouseholdSharedCopy(kind: "recipe" | "cookbook", id: string, shared: boolean) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { showError, toast } = usePlatform();
  const input = { kind, id };
  const { data: copy } = useQuery({
    ...trpc.householdShares.copy.queryOptions(input),
    enabled: shared,
  });
  // Saving needs the server: no optimistic copy, and the Outbox never queues it.
  const { mutate, isPending } = useMutation(
    trpc.householdShares.save.mutationOptions({
      onSuccess: (saved) =>
        queryClient.setQueryData(trpc.householdShares.copy.queryKey(input), () => ({ saved })),
      onError: () =>
        toast.show({
          severity: "danger",
          title: toast.translate(`recipes.savedCopy.${WORDS[kind].notSaved}`),
        }),
    })
  );
  const { open, isOpening } = useOpenCopy(
    async () =>
      (
        await queryClient.query({
          ...trpc.householdShares.copy.queryOptions(input),
          staleTime: 0,
        })
      )?.saved,
    showError
  );

  return {
    available: shared && Boolean(copy),
    kind,
    /** The button's words for this kind, under `recipes.savedCopy`. */
    words: WORDS[kind],
    saved: copy?.saved ?? null,
    save: () => mutate(input),
    open,
    isPending: isPending || isOpening,
  };
}

/** What a page's Save action draws, from a Share Link or a Household Share. */
export type SharedCopyAction = ReturnType<typeof useSharedCopy>;
