import { useCategoryLabel } from "@/hooks/use-category-label";
import { useIntl } from "react-intl";

import { useConnectivity } from "@norish/shared-react/offline/react";
import { useLibraryList, useLibrarySuggestions } from "@norish/shared-react/recipes";
import { useSettledText } from "@norish/shared-react/settled-text";

import {
  byMatch,
  narrowRowName,
  narrowRows,
  RECIPE_SUGGESTIONS,
  SUGGESTIONS_DEBOUNCE_MS,
  suggestionText,
} from "../utils/search-suggestions";
import { useSearchFilters } from "./use-search-filters";

/** What the typing state suggests for `text`: the top recipes of the results it would confirm to (the
 * same Search Scope, filters and sort) and the Ingredients, Tags and Categories to narrow to, each in
 * the Completion match rule's order. Nothing is read unless `typing`, and nothing Offline. */
export function useTypingSuggestions(text: string, typing: boolean) {
  const intl = useIntl();
  const categoryLabel = useCategoryLabel();
  const filters = useSearchFilters();
  const { isOffline } = useConnectivity();
  const settled = useSettledText(text, SUGGESTIONS_DEBOUNCE_MS);
  // Offline nothing is asked, so there is no read, no skeleton and no row.
  const asked = isOffline ? "" : suggestionText(settled);
  const wanted = isOffline ? "" : suggestionText(text);
  const recipes = useLibraryList({
    sortBeatsRank: true,
    limit: RECIPE_SUGGESTIONS,
    filters: { ...filters, rawInput: asked },
    enabled: typing && asked !== "",
  });
  const narrow = useLibrarySuggestions(asked, typing, filters);
  const rows = narrowRows(
    {
      suggestions: asked === "" ? undefined : narrow.data,
      locale: intl.locale,
      text: asked,
      categoryLabel,
    },
    filters
  );

  return {
    asked,
    // Typed ahead of the first ask, or a first or slow read: the last suggestions stay otherwise.
    loading: (asked === "" && wanted !== "") || recipes.isLoading || narrow.isLoading,
    recipes: asked === "" ? [] : byMatch(asked, recipes.recipes, (recipe) => recipe.name),
    narrowRows: byMatch(asked, rows, narrowRowName),
  };
}
