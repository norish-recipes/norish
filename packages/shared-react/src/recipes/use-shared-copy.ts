"use client";

import { useState } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { PublicSharedViewDTO, SavedCopyDto } from "@norish/shared/contracts";

import { toastFailure, usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { queryInputOf } from "../trpc/query-input";
import { SHARED_VIEW_FRESHNESS, sharedViewInput } from "./use-shared-view-query";

/** Per kind, under `recipes.savedCopy`: the button's Save, Open copy and Open of an original the
 * reader may use, and what a failed save says (only that it did not happen). */
const WORDS = {
  recipe: { save: "save", open: "open", openOriginal: "openRecipe", notSaved: "notSaved" },
  cookbook: {
    save: "saveCookbook",
    open: "open",
    openOriginal: "openCookbook",
    notSaved: "cookbookNotSaved",
  },
  // A plan entry is always the reader's own; an original is planned, never opened.
  plannedRecipe: {
    save: "plan",
    open: "openPlan",
    openOriginal: "openPlan",
    notSaved: "notPlanned",
  },
} as const satisfies Record<
  SavedCopyDto["kind"],
  Record<"save" | "open" | "openOriginal" | "notSaved", string>
>;

/** A Share Link (`recipeId` a cookbook's recipe, `recipeOnly` a planned recipe's recipe unplanned),
 * or something seen only through a Household Share; a planned recipe's copy is an own entry. */
export type CopySource =
  | { token: string; recipeId?: string | null; recipeOnly?: boolean }
  | { kind: "recipe" | "cookbook" | "plannedRecipe"; id: string };

/** A page's Save (a planned recipe's: Plan), then Open copy once the household has one;
 * Open recipe (or cookbook) from the start when the reader may use the original. */
export type SharedCopy = {
  /** False for anyone the source offers no copy to: the Owner's household, or signed out. */
  available: boolean;
  kind: SavedCopyDto["kind"];
  /** The button's words now, under `recipes.savedCopy`. */
  label: string;
  /** The household's copy once it has one, or the original the reader may use. */
  saved: SavedCopyDto | null;
  isPending: boolean;
  /** Saves, or opens the copy with `go` after a reread: it may have been deleted since, and Save
   * is then offered again. */
  press: (go: (saved: SavedCopyDto) => void) => void;
};

/** The one Save action of a Share Link page, or of a recipe or cookbook shared with the household;
 * none without a source. */
export function useSharedCopy(source: CopySource | null): SharedCopy {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { showError, toast } = usePlatform();
  const link =
    source && "token" in source ? sharedViewInput(source.token, source.recipeId ?? null) : null;
  const thing = source && "kind" in source ? source : null;
  const recipeOnly = Boolean(source && "token" in source && source.recipeOnly);
  // The one place a link's view says this button's copy: Save beside Plan reads the recipe's.
  const copyOf = (shown: PublicSharedViewDTO | undefined) =>
    !recipeOnly ? shown?.copy : shown?.kind === "plannedRecipe" ? shown.recipeCopy : undefined;
  const withCopy = (shown: PublicSharedViewDTO, saved: SavedCopyDto): PublicSharedViewDTO =>
    !recipeOnly
      ? { ...shown, copy: { saved } }
      : shown.kind === "plannedRecipe"
        ? { ...shown, recipeCopy: { saved } }
        : shown;
  const linkRead = {
    ...trpc.shareLinks.getShared.queryOptions(link ?? skipToken),
    ...SHARED_VIEW_FRESHNESS,
  };
  const thingRead = trpc.householdShares.copy.queryOptions(thing ?? skipToken);
  const { data: view } = useQuery(linkRead);
  const { data: held } = useQuery(thingRead);
  const copy = link ? copyOf(view) : held;
  const kind = recipeOnly ? "recipe" : (thing?.kind ?? view?.kind ?? "recipe");
  const [isOpening, setIsOpening] = useState(false);

  const answered = {
    onSuccess: (saved: SavedCopyDto) => {
      if (link) {
        queryClient.setQueryData<PublicSharedViewDTO>(
          linkRead.queryKey,
          (old) => old && withCopy(old, saved)
        );
      } else queryClient.setQueryData(thingRead.queryKey, () => ({ saved }));
      // Plan can save the recipe's copy too, which its Save then opens.
      if (saved.kind === "plannedRecipe") {
        if (link) void queryClient.invalidateQueries({ queryKey: linkRead.queryKey });
        void queryClient.invalidateQueries({
          queryKey: trpc.householdShares.copy.pathKey(),
          predicate: (query) => {
            const input = queryInputOf(query.queryKey);

            return (
              typeof input === "object" &&
              input !== null &&
              "kind" in input &&
              input.kind === "recipe"
            );
          },
        });
      }
    },
    onError: (error: unknown) =>
      toastFailure(toast, error, () =>
        toast.show({
          severity: "danger",
          title: toast.translate(`recipes.savedCopy.${WORDS[kind].notSaved}`),
        })
      ),
  };
  // Saving needs the server: no optimistic copy, and the Outbox never queues it.
  const linkSave = useMutation(trpc.shareLinks.save.mutationOptions(answered));
  const thingSave = useMutation(trpc.householdShares.save.mutationOptions(answered));

  const reread = async () =>
    link
      ? copyOf(await queryClient.query({ ...linkRead, staleTime: 0 }))?.saved
      : (await queryClient.query({ ...thingRead, staleTime: 0 }))?.saved;

  const open = async (go: (saved: SavedCopyDto) => void) => {
    if (isOpening) return;
    setIsOpening(true);
    await reread()
      .then((saved) => {
        if (saved) go(saved);
      })
      .catch((error: unknown) => showError(error, "shared-copy:open"))
      .finally(() => setIsOpening(false));
  };

  const saved = copy?.saved ?? null;
  const words = WORDS[kind];

  return {
    available: Boolean(copy),
    kind,
    label:
      saved?.kind !== "plannedRecipe" && saved?.original
        ? words.openOriginal
        : saved
          ? words.open
          : words.save,
    saved,
    isPending: linkSave.isPending || thingSave.isPending || isOpening,
    press: (go) => {
      if (saved) void open(go);
      else if (link) linkSave.mutate(recipeOnly ? { ...link, recipeOnly } : link);
      else if (thing) thingSave.mutate(thing);
    },
  };
}
