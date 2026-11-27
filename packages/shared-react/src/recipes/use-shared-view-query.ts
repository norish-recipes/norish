"use client";

import { useQuery } from "@tanstack/react-query";

import type { PublicSharedViewDTO } from "@norish/shared/contracts";

import { useTRPC } from "../trpc";
import { retryUnlessNotFound } from "../trpc/not-found";

/** What a Share Link shows: its recipe, cookbook or planned recipe, or with `recipeId` a recipe of
 * its cookbook. */
export function useSharedViewQuery(
  token: string,
  recipeId: string | null = null
): { view: PublicSharedViewDTO | null; isLoading: boolean; error: unknown } {
  const trpc = useTRPC();
  const query = useQuery({
    ...trpc.shareLinks.getShared.queryOptions(recipeId ? { token, recipeId } : { token }),
    retry: retryUnlessNotFound,
  });

  return { view: query.data ?? null, isLoading: query.isLoading, error: query.error };
}
