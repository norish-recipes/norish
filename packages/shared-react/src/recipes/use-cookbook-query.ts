"use client";

import { useQuery } from "@tanstack/react-query";

import type { CookbookSummaryDTO } from "@norish/shared/contracts";

import { useRights } from "../reader/use-permissions";
import { useTRPC } from "../trpc";
import { isNotFoundError, retryUnlessNotFound } from "../trpc/not-found";

export type CookbookQueryResult = {
  cookbook: CookbookSummaryDTO | undefined;
  isLoading: boolean;
  /** True only once the server has answered NOT_FOUND; any other failure keeps the page loading. */
  isNotFound: boolean;
  error: unknown;
};

export function useCookbookQuery(
  cookbookId: string,
  { enabled = true }: { enabled?: boolean } = {}
): CookbookQueryResult {
  const trpc = useTRPC();
  const { outOfView } = useRights();
  const { data, error, isLoading } = useQuery({
    ...trpc.cookbooks.get.queryOptions({ id: cookbookId }),
    enabled: enabled && Boolean(cookbookId),
    retry: retryUnlessNotFound,
  });
  // Held but no longer the Reader's to view: gone, whatever the cache still has.
  const gone = !!data && outOfView(data);

  return {
    cookbook: gone ? undefined : (data ?? undefined),
    isLoading,
    isNotFound: gone || (!data && isNotFoundError(error)),
    error,
  };
}
