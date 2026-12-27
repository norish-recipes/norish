import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  PantryBarcodeInput,
  PantryFoodSaveInput,
  PantryIngredientDto,
} from "@norish/shared/contracts";
import type { FoundFood, PantryStock } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { foodName } from "@norish/shared/lib/ingredient-names";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import {
  entriesOfFood,
  pantryStock,
  readTypedFoods,
  withStoredUnit,
} from "@norish/shared/lib/pantry";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PantryData, PantryMutationsResult, PickedFood } from "./types";
import type { PantryWrite } from "./use-pantry-cache";
import { useSpellingRules, useUnitsQuery } from "../config";
import { markHousehold, shouldPreserveOptimisticUpdate } from "../offline/optimistic-updates";
import { PANTRY_WRITES_SCOPE } from "../offline/write-scopes";
import { toastFailure, usePlatform } from "../platform/platform";
import { useStaleRefusal } from "../platform/stale-write";
import { useToday } from "../reader/use-today";
import { useTRPC } from "../trpc";
import { projectedMutation } from "../trpc/projected-mutation";
import { addPantryEntry, savePantryEntries } from "./pantry-merge";
import { usePantryCache } from "./use-pantry-cache";

type PantryInputs = inferRouterInputs<AppRouter>["pantry"];
type PantryAnswer = inferRouterOutputs<AppRouter>["pantry"]["addFood"];

/** An add, the name its failure's toast shows, and the write it is in the cache. */
type Add = {
  payload: PantryInputs["addFood"];
  shownAs?: string;
  write: PantryWrite;
};

type Save = { save: PantryFoodSaveInput; write: PantryWrite };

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

/** A write made again on `rows`, which stay as they are where the folding rule refuses it there. */
const redone = (redo: () => PantryData | null, rows: PantryData) =>
  unlessRefused(redo, () => {}) ?? rows;

export function usePantryMutations(): PantryMutationsResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { showError, toast } = usePlatform();
  const refuseStale = useStaleRefusal();
  const rules = useSpellingRules();
  const { units } = useUnitsQuery();
  const today = useToday();

  const { queryKey: pantryKey, held, write, settle, refuse, mergeAnswer } = usePantryCache();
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
  const onSettled = (
    _data: unknown,
    error: unknown,
    { write: settled }: { write: PantryWrite }
  ) => {
    settle(settled);
    if (error && shouldPreserveOptimisticUpdate(error)) return;
    if (queryClient.isMutating({ mutationKey: trpc.pantry.pathKey() }) > 1) return;
    // A first read, or one off screen, is not cancelled by the invalidation and would clear it.
    void queryClient.cancelQueries({ queryKey: pantryKey });
    void queryClient.invalidateQueries({ queryKey: pantryKey });
  };

  const onMutate = () => markHousehold(queryClient);

  // Each answer is handled in useMutation's own options, which run whatever is mounted: a `mutate`
  // call's own callbacks are dropped once its observer mutates again.
  const addOptions = {
    ...projectedMutation(trpc.pantry.addFood.mutationOptions(), ({ payload }: Add) => payload),
    scope: PANTRY_WRITES_SCOPE,
    onMutate,
    onSuccess: (
      { entries, removedIds }: PantryAnswer,
      { payload: { id } }: Add,
      madeIn: HouseholdMark | undefined
    ) => {
      const stored = entries.some((entry) => entry.id === id);

      // The entries as stored take the tentative row's place, under whichever id they are.
      mergeAnswer(
        { entries, removedIds: stored || !id ? removedIds : [...removedIds, id] },
        madeIn
      );
    },
    onError: (
      error: unknown,
      { shownAs, write: refused }: Add,
      madeIn: HouseholdMark | undefined
    ) => {
      if (shouldPreserveOptimisticUpdate(error)) return;
      addFailed(error, shownAs);
      // It goes at once, as a later send Queued reads nothing.
      refuse(refused, madeIn);
    },
    onSettled,
  };
  const saveOptions = {
    ...projectedMutation(trpc.pantry.saveFood.mutationOptions(), ({ save }: Save) => save),
    scope: PANTRY_WRITES_SCOPE,
    onMutate,
    onSuccess: (
      { stale, removedIds }: inferRouterOutputs<AppRouter>["pantry"]["saveFood"],
      { write: saved }: Save,
      madeIn: HouseholdMark | undefined
    ) => {
      if (stale) {
        refuseStale(CONTEXT);
        refuse(saved, madeIn);
      }
      // An echo of one still on its way stays out.
      mergeAnswer({ entries: [], removedIds }, madeIn);
    },
    onError: (error: unknown, { write: refused }: Save, madeIn: HouseholdMark | undefined) => {
      if (shouldPreserveOptimisticUpdate(error)) return;
      writeFailed(error);
      refuse(refused, madeIn);
    },
    onSettled,
  };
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
      oneFood = false,
      locale = "en",
      catalogue,
      barcode,
    }: {
      splitCommas?: boolean;
      oneFood?: boolean;
      locale?: string;
      catalogue?: readonly FoundFood[];
      barcode?: PantryBarcodeInput;
    } = {}
  ) => {
    const id = createClientId();
    const picked = typeof food === "string" ? null : food;
    const name = foodName(food).trim();
    const stock = withStoredUnit(pantryStock(given), units);
    const taught = barcode && {
      code: barcode.code,
      ...(barcode.size && { size: withStoredUnit(barcode.size, units) }),
    };
    const payload = picked
      ? {
          id,
          ingredientId: picked.ingredientId,
          recipeIngredientId: picked.recipeIngredientId,
          ...stock,
          barcode: taught,
        }
      : {
          id,
          name,
          ...(splitCommas && { splitCommas }),
          ...(oneFood && { oneFood }),
          ...stock,
          barcode: taught,
        };
    const typed =
      !picked && (splitCommas || oneFood)
        ? readTypedFoods(name, held(), rules, { catalogue, locale }).entry
        : undefined;
    const tentative: PantryIngredientDto = {
      id,
      // The member is not known here; the echo replaces this row under its own id.
      userId: "",
      // A typed text has the food known by it, none until the server answers where none is.
      ingredientId: picked?.ingredientId ?? typed?.ingredientId ?? "",
      // A list is one entry of its own until the server answers with one for each food; one food
      // keeps its whole name.
      name: oneFood ? name : (typed?.name ?? name),
      ...stock,
      runOut: false,
      ancestorIds: picked?.ancestorIds ?? [],
      localeNames: picked?.localeNames ?? {},
      version: 1,
    };
    const fold = (rows: PantryData) =>
      addPantryEntry(rows, tentative, entriesOfFood(rows, tentative, rules), today);
    const shown = unlessRefused(
      () => fold(held()),
      (error) => addFailed(error, shownAs)
    );

    if (!shown) return null;
    // Queued for Replay, the add stands where it is shown.
    const added = write(shown.rows, (rows) => redone(() => fold(rows).rows, rows));

    return mutateAdd({ payload, shownAs, write: added }).then(
      ({ entries: [first] }) => first?.id ?? null,
      (error: unknown) => (shouldPreserveOptimisticUpdate(error) ? shown.entryId : null)
    );
  };

  const savePantryFood = (save: PantryFoodSaveInput) => {
    const rows = unlessRefused(() => savePantryEntries(held(), save, rules, today), writeFailed);

    // Refused here as the server would refuse it.
    if (rows === null) refuseStale(CONTEXT);
    if (!rows) return false;
    const redo = (on: PantryData) => redone(() => savePantryEntries(on, save, rules, today), on);

    mutateSave({ save, write: write(rows, redo) });

    return true;
  };

  return {
    addPantryIngredient,
    savePantryFood,
    isAdding: addMutation.isPending,
  };
}
