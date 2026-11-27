"use client";

import type { QueryKey } from "@tanstack/react-query";
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import type { PublicRecipeViewDTO } from "@norish/shared/contracts";

import { useTRPC } from "../trpc";
import { retryUnlessNotFound } from "../trpc/not-found";

type SharedRecipeQueryResult = {
  recipe: PublicRecipeViewDTO | null;
  isLoading: boolean;
  error: unknown;
  queryKey: QueryKey;
  invalidate: () => void;
};

export function useSharedRecipeQuery(token: string | null): SharedRecipeQueryResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.shareLinks.getShared.queryKey({ token: token ?? "" });
  const query = useQuery({
    ...trpc.shareLinks.getShared.queryOptions({ token: token ?? "" }),
    enabled: !!token,
    retry: retryUnlessNotFound,
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey });
  }, [queryClient, queryKey]);

  return {
    recipe: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    queryKey,
    invalidate,
  };
}
