import type { inferRouterInputs } from "@trpc/server";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { HeldFood, PantryStock } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import {
  joinedByAnd,
  mayBeSeveralFoods,
  pantryStock,
  readTypedFoods,
  withStoredUnit,
} from "@norish/shared/lib/pantry";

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
  entriesOfFood,
  goneEntriesOf,
  isUnsyncedPantryItem,
  savePantryEntries,
} from "./pantry-merge";

type PantryInputs = inferRouterInputs<AppRouter>["pantry"];

/** An add, and the name its failure's toast shows. */
type Add = { payload: PantryInputs["add"]; shownAs?: string };

const CONTEXT = "pantry-mutations";

/** What a write leaves, undefined where the folding rule refuses its amounts. */
function unlessRefused<T>(fold: () => T, refused: (error: unknown) => void): T | undefined {
  try {
    return fold();
  } catch (error) {
    refused(error);

    return undefined;
  }
}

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
  /** Shows the Pantry as a write leaves it, unless it is not read yet. */
  const show = (rows: PantryData) => writeOverRead(queryClient, pantryKey, (prev) => prev && rows);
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
  const saveOptions = trpc.pantry.saveFood.mutationOptions({
    scope,
    onSuccess: ({ stale, removedIds }) => {
      if (stale) refuseStale(CONTEXT);
      // An echo of one still on its way stays out.
      for (const id of removedIds) goneEntriesOf(queryClient).add(id);
    },
    onError: (error) => {
      if (!shouldPreserveOptimisticUpdate(error)) writeFailed(error);
    },
    onSettled,
  });
  const addMutation = useMutation(addOptions);
  const { mutateAsync: mutateAdd } = addMutation;
  const { mutate: mutateSave } = useMutation(saveOptions);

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
    const joins = read && !mayBeSeveralFoods(tentative, rules) ? read.named[0] : tentative;
    const ofFood = joins ? entriesOfFood(held(), joins, rules) : [];
    const shown = unlessRefused(
      () => addPantryEntry(held(), tentative, ofFood, today),
      (error) => addFailed(error, shownAs)
    );

    if (!shown) return null;
    show(shown.rows);

    // Queued for Replay, the add stands where it is shown.
    return mutateAdd({ payload, shownAs }).catch((error: unknown) =>
      shouldPreserveOptimisticUpdate(error) ? shown.entryId : null
    );
  };

  const savePantryFood = (save: PantryFoodSaveInput) => {
    const rows = unlessRefused(() => savePantryEntries(held(), save, rules, today), writeFailed);

    // Refused here as the server would, whose newer version this cache already holds.
    if (rows === null) refuseStale(CONTEXT);
    if (!rows) return;
    show(rows);
    mutateSave(save);
  };

  return {
    addPantryIngredient,
    savePantryFood,
    isAdding: addMutation.isPending,
  };
}
