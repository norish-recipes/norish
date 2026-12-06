"use client";

import { skipToken, useQuery } from "@tanstack/react-query";

import type { PublicSharedViewDTO } from "@norish/shared/contracts";

import { useTRPC } from "../trpc";
import { retryUnlessNotFound } from "../trpc/not-found";
import { READ_AT_EACH_OPENING } from "../trpc/read-status";

/** The read of a Share Link's page: the link's own target, or with `recipeId` a recipe of its cookbook. */
export const sharedViewInput = (token: string, recipeId: string | null) =>
  recipeId ? { token, recipeId } : { token };

/** How every screen reads a Share Link: the server's answer of now, read at each opening and
 * dropped once no screen shows it, since the link can be revoked at any time. */
export const SHARED_VIEW_FRESHNESS = { retry: retryUnlessNotFound, ...READ_AT_EACH_OPENING };

/** What a Share Link shows: its recipe, cookbook or planned recipe, or with `recipeId` a recipe of
 * its cookbook; a null `token` asks nothing. */
export function useSharedViewQuery(
  token: string | null,
  recipeId: string | null = null
): { view: PublicSharedViewDTO | null; isLoading: boolean; error: unknown } {
  const trpc = useTRPC();
  const query = useQuery({
    ...trpc.shareLinks.getShared.queryOptions(
      token === null ? skipToken : sharedViewInput(token, recipeId)
    ),
    ...SHARED_VIEW_FRESHNESS,
  });

  return { view: query.data ?? null, isLoading: query.isLoading, error: query.error };
}
