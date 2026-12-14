import type { inferRouterInputs } from "@trpc/server";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { HeldFood, PantryEntryEdit, PantryStock } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import {
  joinedByAnd,
  mayBeSeveralFoods,
  pantryStock,
  readTypedFoods,
  withStoredUnit,
} from "@norish/shared/lib/pantry";

import type { PantryWritten } from "./pantry-merge";
import type { PantryData, PantryMutationsResult, PickedFood } from "./types";
import { useSpellingRules, useUnitsQuery } from "../config";
import { shouldPreserveOptimisticUpdate } from "../offline/optimistic-updates";
import { editCachedReads, writeOverRead } from "../offline/write-over-read";
import { toastFailure, usePlatform } from "../platform/platform";
import { useStaleRefusal } from "../platform/stale-write";
import { useToday } from "../reader/use-today";
import { useTRPC } from "../trpc";
import { projectedMutation } from "../trpc/projected-mutation";
import {
  addPantryEntry,
  editPantryEntry,
  entriesOfFood,
  goneEntriesOf,
  isUnsyncedPantryItem,
  pantryEntryUsedUp,
} from "./pantry-merge";

type PantryInputs = inferRouterInputs<AppRouter>["pantry"];

/** An add, and the name its failure's toast shows. */
type Add = { payload: PantryInputs["add"]; shownAs?: string };

const CONTEXT = "pantry-mutations";

export function usePantryMutations(): PantryMutationsResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { session, showError, toast } = usePlatform();
  const refuseStale = useStaleRefusal();
  const rules = useSpellingRules();
  const { units } = useUnitsQuery();
  const today = useToday();

  const pantryKey = trpc.pantry.list.queryKey();

  const held = () => queryClient.getQueryData<PantryData>(pantryKey) ?? [];
  const heldEntry = (entryId: string) => held().find((row) => row.id === entryId);

  /** Shows a change, unless the Pantry is not read yet; null where the folding rule refuses it. */
  const show = (
    change: (rows: PantryData) => PantryWritten,
    refused: (error: unknown) => void
  ): PantryWritten | null => {
    try {
      const written = change(held());

      writeOverRead(queryClient, pantryKey, (prev) => prev && written.rows);

      return written;
    } catch (error) {
      refused(error);

      return null;
    }
  };
  const addFailed = (error: unknown, shownAs?: string) =>
    toastFailure(toast, error, () =>
      toast.show({
        severity: "danger",
        title: shownAs
          ? toast.translate("groceries.pantry.keepFailed", { name: shownAs })
          : toast.translate("groceries.panel.keepFailed"),
      })
    );
  const writeFailed = (error: unknown) => showError(error, CONTEXT);
  // However the last live write settles, the Pantry is read after it; Recovery reads after Queued ones.
  const onSettled = (_data: unknown, error: unknown) => {
    if (error && shouldPreserveOptimisticUpdate(error)) return;
    if (queryClient.isMutating({ mutationKey: trpc.pantry.pathKey() }) > 1) return;
    // A first read, or one off screen, is not cancelled by the invalidation and would clear it.
    void queryClient.cancelQueries({ queryKey: pantryKey });
    void queryClient.invalidateQueries({ queryKey: pantryKey });
  };

  // Every write goes one at a time, in the order made: each is sent at the version the one before
  // it bumped in the cache, so one sent ahead would be refused as stale, or name an entry not there.
  const scope = { id: "pantry-writes" };
  // Each answer is handled in useMutation's own options, which run whatever is mounted: a `mutate`
  // call's own callbacks are dropped once its observer mutates again.
  const addOptions = {
    ...projectedMutation(trpc.pantry.add.mutationOptions(), ({ payload }: Add) => payload),
    scope,
    onSuccess: (answeredId: string, { payload: { id } }: Add) => {
      const userId = session.user?.id ?? "";

      // The tentative row is the entry answered, or one too many where that is held; and the
      // member's, so it opens without waiting for its echo.
      editCachedReads<PantryData>(queryClient, { queryKey: pantryKey, exact: true }, (rows) =>
        rows
          .filter(
            (row) =>
              row.id !== id || !rows.some((other) => other !== row && other.id === answeredId)
          )
          .map((row) =>
            isUnsyncedPantryItem(row) && (row.id === id || row.id === answeredId)
              ? { ...row, id: answeredId, userId }
              : row
          )
      );
    },
    onError: (error: unknown, { shownAs }: Add) => {
      if (!shouldPreserveOptimisticUpdate(error)) addFailed(error, shownAs);
    },
    onSettled,
  };
  const versioned = {
    scope,
    onSuccess: (
      { stale, id }: { stale: boolean; id: string | null },
      payload: { id: string; seen?: ReadonlyArray<{ id: string }> }
    ) => {
      if (stale) refuseStale(CONTEXT);
      // Ended up elsewhere, or nowhere: the entry is gone, and an echo still on its way stays out.
      else if (id !== payload.id) {
        for (const entry of [payload, ...(payload.seen ?? [])])
          goneEntriesOf(queryClient).add(entry.id);
      }
    },
    onError: (error: unknown) => {
      if (!shouldPreserveOptimisticUpdate(error)) writeFailed(error);
    },
    onSettled,
  };
  const editOptions = trpc.pantry.edit.mutationOptions(versioned);
  const usedUpOptions = trpc.pantry.markUsedUp.mutationOptions(versioned);
  const removeOptions = trpc.pantry.remove.mutationOptions(versioned);
  const addMutation = useMutation(addOptions);
  const { mutateAsync: mutateAdd } = addMutation;
  const { mutate: mutateEdit } = useMutation(editOptions);
  const { mutate: mutateUsedUp } = useMutation(usedUpOptions);
  const removeMutation = useMutation(removeOptions);
  const { mutate: mutateRemove } = removeMutation;

  // Optimistic under a client-minted id the server honours (ADR-0003), so a queued add stays
  // addressable; a picked food carries its Ingredient, a typed one only its name.
  const addPantryIngredient = async (
    food: string | PickedFood,
    shownAs?: string,
    given: Partial<PantryStock> = {},
    {
      splitCommas = false,
      locale = "en",
      catalogue,
    }: { splitCommas?: boolean; locale?: string; catalogue?: readonly HeldFood[] } = {}
  ) => {
    const id = createClientId();
    const picked = typeof food === "string" ? null : food;
    const name = typeof food === "string" ? food.trim() : food.name;
    const stock = withStoredUnit(pantryStock(given), units);
    const payload = picked
      ? {
          id,
          ingredientId: picked.ingredientId,
          recipeIngredientId: picked.recipeIngredientId,
          ...stock,
        }
      : { id, name, ...(splitCommas && { splitCommas }), ...stock };
    const read =
      !picked && splitCommas ? readTypedFoods(name, held(), rules, catalogue) : undefined;
    const tentative: PantryIngredientDto = {
      id,
      // The member is not known here, any more than a typed name's Ingredient is; the echo
      // replaces this row under its own id.
      userId: "",
      ingredientId: picked?.ingredientId ?? "",
      // A list is one entry of its own until the server answers with one for each food.
      name: read ? joinedByAnd(read.foods, locale) : name,
      ...stock,
      runOut: false,
      ancestorIds: picked?.ancestorIds ?? [],
      localeNames: picked?.localeNames ?? {},
      version: 1,
    };
    // A text that may name several foods is an entry of its own until the server has split it.
    const named = read && !mayBeSeveralFoods(tentative, rules) ? read.named : undefined;
    const shown = show(
      (rows) =>
        addPantryEntry(rows, tentative, named ?? entriesOfFood(rows, tentative, rules), today),
      (error) => addFailed(error, shownAs)
    );

    if (!shown) return null;

    // Queued for Replay, the add stands where it is shown.
    return mutateAdd({ payload, shownAs }).catch((error: unknown) =>
      shouldPreserveOptimisticUpdate(error) ? shown.entryId : null
    );
  };

  /** The entry a write is about; none where it is no longer at the version the member saw, which
   * is refused here as the server would, whose newer version this cache already holds. */
  const entryAsSeen = (entryId: string, seenVersion: number | undefined) => {
    const entry = heldEntry(entryId);

    if (!entry || seenVersion === undefined || entry.version === seenVersion) return entry;
    refuseStale(CONTEXT);

    return undefined;
  };

  const editPantryIngredient = (entryId: string, given: PantryEntryEdit, seenVersion?: number) => {
    const edit = withStoredUnit(given, units);
    const entry = entryAsSeen(entryId, seenVersion);
    const shown = entry && show((rows) => editPantryEntry(rows, entry, edit, rules), writeFailed);

    if (shown) mutateEdit({ id: entryId, version: entry.version, ...edit });
  };

  const markPantryIngredientUsedUp = (entryId: string, seenVersion?: number) => {
    const entry = entryAsSeen(entryId, seenVersion);
    const shown = entry && show((rows) => pantryEntryUsedUp(rows, entry, rules), writeFailed);

    if (shown) mutateUsedUp({ id: entryId, version: entry.version });
  };

  const removePantryFood = (entryId: string) => {
    const entry = heldEntry(entryId);

    if (!entry) return;
    const entries = entriesOfFood(held(), entry, rules);
    const shown = show(
      (rows) => ({ rows: rows.filter((row) => !entries.includes(row)), entryId: null }),
      writeFailed
    );

    if (!shown) return;
    mutateRemove({
      id: entryId,
      // Refused where the food is no longer as shown, such as restocked by a housemate.
      seen: entries.map(({ id, version }) => ({ id, version })),
      tentative: entries.some(isUnsyncedPantryItem),
    });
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
