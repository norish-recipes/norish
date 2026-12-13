import { z } from "zod";

import type { toRecipesQueryFilters } from "./filter-contract";
import { pantryQueryFields } from "./filter-contract";

/** Filters as the list queries take them: toRecipesQueryFilters' answer, or any part of it. */
export type ListQueryFilters = Partial<ReturnType<typeof toRecipesQueryFilters>> & {
  limit?: number;
  /** An explicit sort orders a search instead of relevance; only `none` still ranks. */
  sortBeatsRank?: boolean;
  /** Each recipe a search returns says which field matched, and where. */
  withMatch?: boolean;
};

/** The fields and defaults both list queries share. */
function listQueryInput(
  {
    search,
    searchFields,
    tags,
    categories,
    filterMode = "AND",
    sortMode = "dateDesc",
    minRating,
    maxCookingTime,
    favoritesOnly = false,
    pantryOnly = false,
    today,
  }: ListQueryFilters,
  limit: number
) {
  return {
    limit,
    search,
    searchFields,
    tags,
    categories,
    filterMode,
    sortMode,
    minRating,
    maxCookingTime,
    favoritesOnly,
    ...pantryQueryFields(pantryOnly, today),
  };
}

/** The Library query's input, as the Library asks for it; the server seeds the same one. */
export function libraryListInput(filters: ListQueryFilters = {}) {
  // The recipe list's default too, so the Warm Set's floor and the first page are one cache entry
  // (ADR-0009).
  return {
    ...listQueryInput(filters, filters.limit ?? 100),
    type: filters.type ?? "all",
    // Left out unless set, so every other caller's input and cache key stay as they were.
    ...(filters.ingredientIds?.length ? { ingredientIds: filters.ingredientIds } : {}),
    ...(filters.from?.length ? { from: filters.from } : {}),
    ...(filters.sortBeatsRank ? { sortBeatsRank: true } : {}),
    ...(filters.withMatch ? { withMatch: true } : {}),
  };
}

export type LibraryListInput = ReturnType<typeof libraryListInput>;

/** Whether a Library input is one of Search's own reads: only those let a sort beat rank. */
export const isSearchListInput = (input: Partial<LibraryListInput> | undefined) =>
  input?.sortBeatsRank === true;

/** The members query's input, as the cookbook page asks; the Warm Set and the server use it too. */
export function cookbookRecipesInput(cookbookId: string, filters: ListQueryFilters = {}) {
  return { cookbookId, ...listQueryInput(filters, filters.limit ?? 50) };
}

/** How the paged queries page: from the cursor their last page names. */
export const byNextCursor = {
  getNextPageParam: <C>(lastPage: { nextCursor: C | null }) => lastPage.nextCursor,
};

/** Where a page of recipes by name starts: after the last one's lowered name and id. */
export const RecipeNameCursorSchema = z.object({ name: z.string(), id: z.uuid() });

export type RecipeNameCursor = z.infer<typeof RecipeNameCursorSchema>;
