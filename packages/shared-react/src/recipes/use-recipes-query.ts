"use client";

import type { QueryKey } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

import type {
  RecipeCategory,
  RecipeDashboardDTO,
  SearchField,
  SortOrder,
} from "@norish/shared/contracts";

import type { InfiniteRecipeData } from "./library-cache";
import { useSlowLoad } from "../slow-load";
import { useTRPC } from "../trpc";
import { usePendingRecipesQuery } from "./use-pending-recipes-query";
import { useRecipesCacheHelpers } from "./use-recipes-cache";

export type RecipeFilters = {
  limit?: number;
  search?: string;
  searchFields?: SearchField[];
  tags?: string[];
  categories?: RecipeCategory[];
  filterMode?: "AND" | "OR";
  sortMode?: SortOrder;
  minRating?: number;
  maxCookingTime?: number;
};

type RecipesQueryResult = {
  recipes: RecipeDashboardDTO[];
  total: number;
  isLoading: boolean;
  /** The rows are the previous list's while this one is read. */
  isPlaceholderData: boolean;
  hasMore: boolean;
  error: unknown;
  queryKey: QueryKey;
  pendingRecipeIds: Set<string>;
  loadMore: () => void;
  addPendingRecipe: (id: string) => void;
  removePendingRecipe: (id: string) => void;
  setRecipesData: (
    updater: (prev: InfiniteRecipeData | undefined) => InfiniteRecipeData | undefined
  ) => void;
  setAllRecipesData: (
    updater: (prev: InfiniteRecipeData | undefined) => InfiniteRecipeData | undefined
  ) => void;
  invalidate: () => Promise<void>;
};

/** The recipes a picker offers to plan or file: only those the reader may use. */
export function useRecipesQuery(filters: RecipeFilters = {}): RecipesQueryResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const {
    limit = 100,
    search,
    searchFields,
    tags,
    categories,
    filterMode = "OR",
    sortMode = "dateDesc",
    minRating,
    maxCookingTime,
  } = filters;

  const { pendingRecipeIds } = usePendingRecipesQuery();

  const { addPendingRecipe, removePendingRecipe } = useRecipesCacheHelpers();

  const infiniteQueryOptions = trpc.recipes.list.infiniteQueryOptions(
    {
      limit,
      search,
      searchFields,
      tags,
      categories,
      filterMode,
      sortMode,
      minRating,
      maxCookingTime,
      // Every caller picks what to plan or file, which a recipe only shared can't be.
      usable: true,
    },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      placeholderData: keepPreviousData,
    }
  );

  const queryKey = infiniteQueryOptions.queryKey;
  const recipesBaseKey = trpc.recipes.list.queryKey({});
  const recipesPath = useMemo(() => [recipesBaseKey[0]], [recipesBaseKey]);

  const { data, error, isLoading, isFetching, isPlaceholderData, hasNextPage, fetchNextPage } =
    useInfiniteQuery(infiniteQueryOptions);
  // The old rows stay while the next read runs; only a slow one brings the skeleton back.
  const slow = useSlowLoad(isPlaceholderData && isFetching);

  const pages = data?.pages;
  const recipes = useMemo(() => {
    if (!pages) return [];

    return pages.flatMap((page) => page.recipes);
  }, [pages]);

  const total = data?.pages?.[0]?.total ?? 0;
  const hasMore = hasNextPage ?? false;

  const loadMore = useCallback(() => {
    if (hasMore && !isFetching) {
      fetchNextPage();
    }
  }, [hasMore, isFetching, fetchNextPage]);

  const setRecipesData = useCallback(
    (updater: (prev: InfiniteRecipeData | undefined) => InfiniteRecipeData | undefined) => {
      queryClient.setQueryData<InfiniteRecipeData>(queryKey, updater);
    },
    [queryClient, queryKey]
  );

  const setAllRecipesData = useCallback(
    (updater: (prev: InfiniteRecipeData | undefined) => InfiniteRecipeData | undefined) => {
      const queries = queryClient.getQueriesData<InfiniteRecipeData>({
        queryKey: recipesPath,
      });

      for (const [key] of queries) {
        queryClient.setQueryData<InfiniteRecipeData>(key, updater);
      }
    },
    [queryClient, recipesPath]
  );

  const invalidate = useCallback(() => {
    return queryClient.invalidateQueries({ queryKey: recipesPath });
  }, [queryClient, recipesPath]);

  return {
    recipes,
    total,
    isLoading: isLoading || slow,
    isPlaceholderData,
    hasMore,
    error,
    queryKey,
    pendingRecipeIds,
    loadMore,
    addPendingRecipe,
    removePendingRecipe,
    setRecipesData,
    setAllRecipesData,
    invalidate,
  };
}
