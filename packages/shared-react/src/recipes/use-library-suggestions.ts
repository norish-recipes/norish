"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { CanonicalRecipeFilters } from "@norish/shared/contracts/filter-contract";
import { MAX_FILTER_INGREDIENTS, SUGGEST_TEXT_MAX } from "@norish/shared/contracts/zod";

import { useSlowLoad } from "../slow-load";
import { useTRPC } from "../trpc";

type Applied = Pick<CanonicalRecipeFilters, "ingredients" | "searchTags">;

/** The applied Ingredients and Tags the server leaves out before its cap, within what it takes. */
export function suggestionsExcept(applied: Applied) {
  return {
    exceptIngredientIds: applied.ingredients.slice(0, MAX_FILTER_INGREDIENTS),
    exceptTags: applied.searchTags
      .filter((tag) => tag.length <= SUGGEST_TEXT_MAX)
      .slice(0, MAX_FILTER_INGREDIENTS),
  };
}

/** The Ingredients, Tags and Categories the text can narrow the Library to, leaving out the
 * `applied` chips; nothing is read for empty text, text over what the server takes, or while off. */
export function useLibrarySuggestions(
  text: string,
  enabled = true,
  applied: Applied = { ingredients: [], searchTags: [] }
) {
  const trpc = useTRPC();

  const query = useQuery({
    ...trpc.library.suggest.queryOptions({ text, ...suggestionsExcept(applied) }),
    enabled: enabled && text !== "" && text.length <= SUGGEST_TEXT_MAX,
    placeholderData: keepPreviousData,
  });
  const slow = useSlowLoad(query.isPlaceholderData && query.isFetching);

  return { ...query, isLoading: query.isLoading || slow };
}
