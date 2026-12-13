"use client";

import { useState } from "react";

import type { LibraryMatchDTO } from "@norish/shared/contracts";
import type { CanonicalRecipeFilters } from "@norish/shared/contracts/filter-contract";
import { toRecipesQueryFilters } from "@norish/shared/contracts/filter-contract";

import type { RecipesMutationErrorHandler } from "./recipes-mutation-error";
import {
  useActiveAllergies,
  useFromChoices,
  useHiddenItemVisibility,
  usePermissions,
  withoutHiddenFilters,
} from "../reader";
import { useToday } from "../reader/use-today";
import { useLibraryFilters } from "./library-filters-store";
import { useCookbookRecipesQuery } from "./use-cookbook-recipes-query";
import { useFavoritesMutation } from "./use-favorites-mutation";
import { useFavoritesQuery } from "./use-favorites-query";
import { useLibraryQuery } from "./use-library-query";
import { useRecipesMutations } from "./use-recipes-mutations";

/** Keeps From to the households it still offers: an ended share's, or a left household's, drops
 * out wherever the filters are read. Until the permissions are read, it stands. */
export function useChoosableFrom() {
  const known = usePermissions((permissions) => permissions.householdId !== null);
  const choices = new Set(useFromChoices().map((choice) => choice.id));

  return <T extends Pick<CanonicalRecipeFilters, "from">>(filters: T): T =>
    !known || filters.from.every((id) => choices.has(id))
      ? filters
      : { ...filters, from: filters.from.filter((id) => choices.has(id)) };
}

/** The reader's applied Library filters: what every list, badge and empty state reads. */
export function useAppliedLibraryFilters() {
  const stored = useLibraryFilters((state) => state.filters);

  return withoutHiddenFilters(useChoosableFrom()(stored), useHiddenItemVisibility());
}

/** The Library's filters, as a list query takes them, and whether the stored ones are applied. */
export function useLibraryQueryFilters(override?: CanonicalRecipeFilters) {
  const today = useToday();
  const applied = useAppliedLibraryFilters();
  const visibility = useHiddenItemVisibility();
  const choosable = useChoosableFrom();
  const filters = override ? withoutHiddenFilters(choosable(override), visibility) : applied;
  const isHydrated = useLibraryFilters((state) => state.hydrated);

  return { filters, queryFilters: toRecipesQueryFilters(filters, today), isHydrated };
}

/** Whether the first read under the stored filters is over. The rows held before it were read
 * unfiltered, so until then a placeholder counts as loading rather than as the old rows to keep. */
function useFirstReadDone(isHydrated: boolean, reading: boolean) {
  const [done, setDone] = useState(false);

  if (isHydrated && !reading && !done) setDone(true);

  return done;
}

/** The Library under `filters` (else the reader's), in grid order, loading until they apply; with
 * `withMatch`, `matches` holds each recipe's match by id, and `enabled: false` reads nothing. */
export function useLibraryList({
  sortBeatsRank,
  withMatch,
  limit,
  enabled = true,
  filters,
}: {
  sortBeatsRank?: boolean;
  withMatch?: boolean;
  limit?: number;
  enabled?: boolean;
  filters?: CanonicalRecipeFilters;
} = {}) {
  const { queryFilters, isHydrated } = useLibraryQueryFilters(filters);
  const library = useLibraryQuery(
    { ...queryFilters, sortBeatsRank, withMatch, limit },
    { enabled: isHydrated && enabled }
  );

  const done = useFirstReadDone(isHydrated, library.isPlaceholderData);

  return {
    ...library,
    isLoading: library.isLoading || !isHydrated || !done,
    recipes: library.items.flatMap((item) => (item.kind === "recipe" ? [item.recipe] : [])),
    matches: Object.fromEntries(
      library.items.flatMap((item) =>
        item.kind === "recipe" && item.match ? [[item.recipe.id, item.match] as const] : []
      )
    ) as Record<string, LibraryMatchDTO>,
  };
}

/** A cookbook's members under the reader's filters, loading until the stored filters apply. */
export function useCookbookList(cookbookId: string) {
  const { queryFilters, isHydrated } = useLibraryQueryFilters();
  const members = useCookbookRecipesQuery(cookbookId, queryFilters, { enabled: isHydrated });

  const done = useFirstReadDone(isHydrated, members.isPlaceholderData);

  return { ...members, isLoading: members.isLoading || !isHydrated || !done };
}

/** What a Library card is drawn and acted on with: favourites, the reader's allergies, delete. */
export function useLibraryCards(onMutationError?: RecipesMutationErrorHandler) {
  const { isFavorite } = useFavoritesQuery();
  const { toggleFavorite } = useFavoritesMutation();
  const { deleteRecipes } = useRecipesMutations(onMutationError);
  const { allergies } = useActiveAllergies();

  return { isFavorite, toggleFavorite, deleteRecipes, allergies };
}
