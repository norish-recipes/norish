import type { inferRouterInputs } from "@trpc/server";
import { partialMatchKey, useMutation, useQueryClient } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryEdit, PantryStock } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import { pantryStock } from "@norish/shared/lib/pantry";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PantryWritten } from "./pantry-merge";
import type { PantryData, PantryMutationsResult, PickedFood } from "./types";
import { useSpellingRules } from "../config";
import {
  markHousehold,
  mayRestore,
  shouldPreserveOptimisticUpdate,
} from "../offline/optimistic-updates";
import { writeOverRead } from "../offline/write-over-read";
import { toastFailure, usePlatform } from "../platform/platform";
import { useStaleRefusal } from "../platform/stale-write";
import { useToday } from "../reader/use-today";
import { rereadOnceWritesSettle } from "../realtime/use-realtime-subscription";
import { useTRPC } from "../trpc";
import { projectedMutation } from "../trpc/projected-mutation";
import {
  addPantryEntry,
  editPantryEntry,
  entriesOfFood,
  goneEntriesOf,
  isUnsyncedPantryItem,
  mergePantryRemoved,
  pantryEntryUsedUp,
  takeBackPantryWrite,
} from "./pantry-merge";

type PantryInputs = inferRouterInputs<AppRouter>["pantry"];

/** What a write showed: the entry it ended up in, null where none is left, and the Pantry around it. */
type Shown = HouseholdMark & { entryId: string | null; before: PantryData; after: PantryData };
type Write<Input> = { payload: Input; shown: Shown };
/** An add, and the name its failure's toast shows. */
type Add = Write<PantryInputs["add"]> & { shownAs?: string };

const CONTEXT = "pantry-mutations";

export function usePantryMutations(): PantryMutationsResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { session, showError, toast } = usePlatform();
  const refuseStale = useStaleRefusal();
  const rules = useSpellingRules();
  const today = useToday();

  const pantryKey = trpc.pantry.list.queryKey();

  // Not before the other writes on their way: a read now could miss one and drop what it shows.
  const reread = () =>
    rereadOnceWritesSettle(queryClient, (query) => partialMatchKey(query.queryKey, pantryKey));
  const held = () => queryClient.getQueryData<PantryData>(pantryKey) ?? [];
  const heldEntry = (entryId: string) => held().find((row) => row.id === entryId);

  /** Shows a change, unless the Pantry is not read yet; null where the folding rule refuses it. */
  const show = (
    change: (rows: PantryData) => PantryWritten,
    refused: (error: unknown) => void
  ): Shown | null => {
    const before = held();
    let written: PantryWritten;

    try {
      written = change(before);
    } catch (error) {
      refused(error);

      return null;
    }
    writeOverRead(queryClient, pantryKey, (prev) => prev && written.rows);
    const after = held();
    const gone = goneEntriesOf(queryClient);

    // An earlier write's echo, landing on the way to this one's answer, brings none of them back.
    for (const { id } of before) {
      if (!gone.has(id) && !after.some((row) => row.id === id)) gone.set(id, false);
    }

    return { entryId: written.entryId, before, after, ...markHousehold(queryClient) };
  };
  /** A refused write took nothing away: what comes of those entries is shown again. */
  const unmark = ({ before }: Shown) => {
    const gone = goneEntriesOf(queryClient);

    for (const { id } of before) if (gone.get(id) === false) gone.delete(id);
  };
  /** Takes back what a refused write showed. A read instead would drop what Queued writes show. */
  const takeBack = (shown: Shown) => {
    if (!mayRestore(queryClient, shown)) return;
    unmark(shown);
    const { rows, whole } = takeBackPantryWrite(held(), shown, goneEntriesOf(queryClient));

    writeOverRead(queryClient, pantryKey, (prev) => prev && rows);
    if (!whole) reread();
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

  // Every write goes one at a time, in the order made: each is sent at the version the one before
  // it bumped in the cache, so one sent ahead would be refused as stale, or name an entry not there.
  const scope = { id: "pantry-writes" };
  // Each answer is handled in useMutation's own options, which run whatever is mounted: a `mutate`
  // call's own callbacks are dropped once its observer mutates again.
  const addOptions = {
    ...projectedMutation(trpc.pantry.add.mutationOptions(), ({ payload }: Add) => payload),
    scope,
    onSuccess: (answeredId: string, { payload: { id }, shown: { entryId } }: Add) => {
      const userId = session.user?.id;
      // Folded into an entry not guessed here, the tentative row is that entry, or one too many.
      const settled = (rows: PantryData) => {
        if (!id || answeredId === entryId || answeredId === id) return rows;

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
    onError: (error: unknown, { shown, shownAs }: Add) => {
      if (shouldPreserveOptimisticUpdate(error)) return;
      takeBack(shown);
      addFailed(error, shownAs);
    },
  };
  const versioned = {
    scope,
    // A refused write, or one that ended up in another entry than shown, leaves the cache wrong.
    onSuccess: (
      { stale, id }: { stale: boolean; id: string | null },
      { shown }: { shown: Shown }
    ) => {
      if (stale) {
        unmark(shown);
        refuseStale(CONTEXT);
      }
      if (stale || id !== shown.entryId) reread();
    },
    onError: (error: unknown, { shown }: { shown: Shown }) => {
      if (shouldPreserveOptimisticUpdate(error)) return;
      takeBack(shown);
      writeFailed(error);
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
  const removeOptions = {
    ...projectedMutation(
      trpc.pantry.remove.mutationOptions(),
      ({ payload }: Write<PantryInputs["remove"]>) => payload
    ),
    ...versioned,
  };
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
    given: Partial<PantryStock> = {}
  ) => {
    const id = createClientId();
    const picked = typeof food === "string" ? null : food;
    const name = typeof food === "string" ? food.trim() : food.name;
    const stock = pantryStock(given);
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
    const shown = show(
      (rows) => addPantryEntry(rows, tentative, today, rules),
      (error) => addFailed(error, shownAs)
    );

    if (!shown) return null;

    // Queued for Replay, the add stands where it is shown.
    return mutateAdd({ payload, shown, shownAs }).catch((error: unknown) =>
      shouldPreserveOptimisticUpdate(error) ? shown.entryId : null
    );
  };

  const editPantryIngredient = (entryId: string, edit: PantryEntryEdit) => {
    const entry = heldEntry(entryId);
    const shown = entry && show((rows) => editPantryEntry(rows, entry, edit, rules), writeFailed);

    if (shown) mutateEdit({ payload: { id: entryId, version: entry.version, ...edit }, shown });
  };

  const markPantryIngredientUsedUp = (entryId: string) => {
    const entry = heldEntry(entryId);
    const shown = entry && show((rows) => pantryEntryUsedUp(rows, entry, rules), writeFailed);

    if (shown) mutateUsedUp({ payload: { id: entryId, version: entry.version }, shown });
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
      payload: {
        id: entryId,
        // Refused where the food is no longer as shown, such as restocked by a housemate.
        seen: entries.map(({ id, version }) => ({ id, version })),
        tentative: entries.some(isUnsyncedPantryItem),
      },
      shown,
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
