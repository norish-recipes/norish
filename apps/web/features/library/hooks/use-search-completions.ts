"use client";

import { useCategoryLabel } from "@/lib/category-display";
import { useLocale } from "next-intl";

import type { Completions } from "@norish/shared/lib/completions";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  useLibraryFilters,
  useLibraryList,
  useLibrarySuggestions,
} from "@norish/shared-react/recipes";
import { completionsFor } from "@norish/shared/lib/completions";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

/** How many of the top results' titles are offered, ahead of the names to narrow by. */
const TOP_RESULTS = 5;

/**
 * The Completions for the search field's text: the top results' titles, then the Ingredient, Tag
 * and Category names, from the reads the search already makes for the applied text. None offline.
 */
export function useSearchCompletions(typed: string, enabled: boolean): Completions {
  const locale = useLocale();
  const categoryLabel = useCategoryLabel();
  const filters = useLibraryFilters((state) => state.filters);
  const { recipes } = useLibraryList({ enabled });
  const { data: names } = useLibrarySuggestions(filters.rawInput, enabled, filters);
  const { isOffline } = useConnectivity();

  if (!enabled || isOffline) return { offered: [], ghost: null };

  return completionsFor(typed, [
    ...recipes.slice(0, TOP_RESULTS).map((recipe) => recipe.name),
    ...(names?.ingredients ?? []).map((food) => ingredientDisplayName(food, locale)),
    ...(names?.tags ?? []),
    ...(names?.categories ?? []).map(categoryLabel),
  ]);
}
