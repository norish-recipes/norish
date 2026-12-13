import type { inferRouterInputs } from "@trpc/server";
import { partialMatchKey, useMutation, useQueryClient } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryEdit } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { createClientId } from "@norish/shared/lib/operation-helpers";

import type { PantryData, PantryMutationsResult, PickedFood } from "./types";
import { useSpellingRules } from "../config";
import {
  invalidateUnlessPreserved,
  shouldPreserveOptimisticUpdate,
} from "../offline/optimistic-updates";
import { writeOverRead } from "../offline/write-over-read";
import { toastFailure, usePlatform } from "../platform/platform";
import { useToday } from "../reader/use-today";
import { rereadOnceWritesSettle } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import { projectedMutation } from "../trpc/projected-mutation";
import {
  addPantryEntry,
  editPantryEntry,
  isUnsyncedPantryItem,
  mergePantryRemoved,
  pantryEntryUsedUp,
  removePantryEntries,
} from "./pantry-merge";

type PantryInputs = inferRouterInputs<AppRouter>["pantry"];

/** A write as sent, and the entry it was shown to end up in: null where none is left. */
type Write<Input> = { payload: Input; entryId: string | null };
/** An add, and the name its failure's toast shows. */
type Add = Write<PantryInputs["add"]> & { shownAs?: string };

export function usePantryMutations(): PantryMutationsResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { session, toast } = usePlatform();
  const rules = useSpellingRules();
  const today = useToday();

  const pantryKey = trpc.pantry.list.queryKey();

  // Not before the other writes on their way: a read now could miss one and drop what it shows.
  const reread = () =>
    rereadOnceWritesSettle(queryClient, (query) => partialMatchKey(query.queryKey, pantryKey));
  const held = () => queryClient.getQueryData<PantryData>(pantryKey) ?? [];
  const write = (rows: PantryData) => writeOverRead(queryClient, pantryKey, () => rows);

  // Each answer is handled in useMutation's own options, which run whatever is mounted: a `mutate`
  // call's own callbacks are dropped once its observer mutates again.
  const addOptions = {
    ...projectedMutation(trpc.pantry.add.mutationOptions(), ({ payload }: Add) => payload),
    onSuccess: (answeredId: string, { payload: { id }, entryId }: Add) => {
      const userId = session.user?.id;
      // Folded into an entry not guessed here, the tentative row is that entry, or one too many.
      const settled = (rows: PantryData) => {
        if (!id || answeredId === entryId) return rows;

        return rows.some((row) => row.id === answeredId)
          ? mergePantryRemoved(rows, id)
          : rows.map((row) => (row.id === id ? { ...row, id: answeredId } : row));
      };

      // Answered, the row is the member's: it opens without waiting for its echo.
      queryClient.setQueryData<PantryData>(
        pantryKey,
        (prev) =>
          prev &&
          settled(prev).map((row) =>
            userId && row.id === answeredId && isUnsyncedPantryItem(row) ? { ...row, userId } : row
          )
      );
      if (answeredId !== entryId) reread();
    },
    onError: (error: unknown, { shownAs }: Add) =>
      invalidateUnlessPreserved(() => {
        reread();
        toastFailure(toast, error, () =>
          toast.show({
            severity: "danger",
            title: shownAs
              ? toast.translate("groceries.pantry.keepFailed", { name: shownAs })
              : toast.translate("groceries.panel.keepFailed"),
          })
        );
      })(error),
  };
  // Versioned writes go one at a time, in the order made: each is sent at the version the one
  // before it bumped in the cache, so one sent ahead would be refused as stale.
  const inOrder = { scope: { id: "pantry-writes" }, onError: invalidateUnlessPreserved(reread) };
  // A refused write, or one that ended up in another entry than shown, leaves the cache wrong.
  const versioned = {
    ...inOrder,
    onSuccess: (
      { stale, id }: { stale: boolean; id: string | null },
      { entryId }: { entryId: string | null }
    ) => {
      if (stale || id !== entryId) reread();
    },
  };
  const editOptions = {
    ...projectedMutation(
      trpc.pantry.edit.mutationOptions(),
      ({ payload }: Write<PantryInputs["edit"]>) => payload
    ),
    ...versioned,
  };
  const usedUpOptions = {
    ...projectedMutation(
      trpc.pantry.markUsedUp.mutationOptions(),
      ({ payload }: Write<PantryInputs["markUsedUp"]>) => payload
    ),
    ...versioned,
  };
  const removeOptions = trpc.pantry.remove.mutationOptions(inOrder);
  const addMutation = useMutation(addOptions);
  const { mutateAsync: mutateAdd } = addMutation;
  const { mutate: mutateEdit } = useMutation(editOptions);
  const { mutate: mutateUsedUp } = useMutation(usedUpOptions);
  const removeMutation = useMutation(removeOptions);
  const { mutate: mutateRemove } = removeMutation;

  // Optimistic under a client-minted id the server honours (ADR-0003), so a queued add stays
  // addressable; a picked food carries its Ingredient, a typed one only its name.
  const addPantryIngredient = (
    food: string | PickedFood,
    shownAs?: string,
    entry: PantryEntryEdit = {}
  ) => {
    const id = createClientId();
    const picked = typeof food === "string" ? null : food;
    const name = typeof food === "string" ? food.trim() : food.name;
    const { amount = null, unit = null, expiryDate = null } = entry;
    const stock = { amount, unit, expiryDate };
    const payload = picked
      ? {
          id,
          ingredientId: picked.ingredientId,
          recipeIngredientId: picked.recipeIngredientId,
          ...stock,
        }
      : { id, name, ...stock };
    const tentative: PantryIngredientDto = {
      id,
      // The member is not known here, any more than a typed name's Ingredient is; the echo
      // replaces this row under its own id.
      userId: "",
      ingredientId: picked?.ingredientId ?? "",
      name,
      ...stock,
      runOut: false,
      ancestorIds: picked?.ancestorIds ?? [],
      localeNames: picked?.localeNames ?? {},
      version: 1,
    };
    const { rows, entryId } = addPantryEntry(held(), tentative, today, rules);

    write(rows);

    // Queued for Replay, the add stands where it is shown.
    return mutateAdd({ payload, entryId, shownAs }).catch((error: unknown) =>
      shouldPreserveOptimisticUpdate(error) ? entryId : null
    );
  };

  const entryOf = (id: string) => held().find((row) => row.id === id);

  const editPantryIngredient = (id: string, edit: PantryEntryEdit) => {
    const entry = entryOf(id);

    if (!entry) return;
    const { rows, entryId } = editPantryEntry(held(), entry, edit, rules);

    write(rows);
    mutateEdit({ payload: { id, version: entry.version, ...edit }, entryId });
  };

  const markPantryIngredientUsedUp = (id: string) => {
    const entry = entryOf(id);

    if (!entry) return;
    const { rows, entryId } = pantryEntryUsedUp(held(), entry, rules);

    write(rows);
    mutateUsedUp({ payload: { id, version: entry.version }, entryId });
  };

  const removePantryFood = (id: string) => {
    const entry = entryOf(id);

    if (entry) write(removePantryEntries(held(), entry, rules));
    mutateRemove({ id });
  };

  return {
    addPantryIngredient,
    editPantryIngredient,
    markPantryIngredientUsedUp,
    removePantryFood,
    isAdding: addMutation.isPending,
    isRemoving: removeMutation.isPending,
  };
}
