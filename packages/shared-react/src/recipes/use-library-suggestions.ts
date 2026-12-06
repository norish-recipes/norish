"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { LibrarySuggestionsDTO } from "@norish/shared/contracts";
import type { CanonicalRecipeFilters } from "@norish/shared/contracts/filter-contract";
import { MAX_FILTER_INGREDIENTS, SUGGEST_TEXT_MAX } from "@norish/shared/contracts/zod";

import { useSlowLoad } from "../slow-load";
import { useTRPC } from "../trpc";

type Applied = Pick<CanonicalRecipeFilters, "ingredients" | "searchTags" | "categories">;

/** The applied Ingredients and Tags the server leaves out before its cap, within what it takes. */
export function suggestionsExcept(applied: Omit<Applied, "categories">) {
  return {
    exceptIngredientIds: applied.ingredients.slice(0, MAX_FILTER_INGREDIENTS),
    exceptTags: applied.searchTags
      .filter((tag) => tag.length <= SUGGEST_TEXT_MAX)
      .slice(0, MAX_FILTER_INGREDIENTS),
  };
}

/** The suggestions without the `applied` chips (names in any case), held rows from before a chip too. */
function withoutApplied(data: LibrarySuggestionsDTO, applied: Applied): LibrarySuggestionsDTO {
  const lowered = (names: readonly string[]) => new Set(names.map((name) => name.toLowerCase()));
  const tags = lowered(applied.searchTags);
  const categories = lowered(applied.categories);

  return {
    ingredients: data.ingredients.filter((food) => !applied.ingredients.includes(food.id)),
    tags: data.tags.filter((name) => !tags.has(name.toLowerCase())),
    categories: data.categories.filter((name) => !categories.has(name.toLowerCase())),
  };
}

/** The Ingredients, Tags and Categories the text can narrow the Library to, leaving out the
 * `applied` chips; nothing is read for empty text, text over what the server takes, or while off. */
export function useLibrarySuggestions(
  text: string,
  enabled = true,
  applied: Applied = { ingredients: [], searchTags: [], categories: [] }
) {
  const trpc = useTRPC();

  const query = useQuery({
    ...trpc.library.suggest.queryOptions({ text, ...suggestionsExcept(applied) }),
    enabled: enabled && text !== "" && text.length <= SUGGEST_TEXT_MAX,
    placeholderData: keepPreviousData,
  });
  const slow = useSlowLoad(query.isPlaceholderData && query.isFetching);

  return {
    ...query,
    data: query.data && withoutApplied(query.data, applied),
    isLoading: query.isLoading || slow,
  };
}
