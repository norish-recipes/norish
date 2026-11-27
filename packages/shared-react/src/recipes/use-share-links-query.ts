"use client";

import type { QueryKey } from "@tanstack/react-query";
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  AdminShareLinkInventoryDto,
  ShareLinkInventoryDto,
  ShareLinkSummaryDto,
} from "@norish/shared/contracts/dto/share-links";

import type { ReadStatus } from "../trpc/read-status";
import { useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { readStatus, rereadAfterWrite } from "../trpc/read-status";

type ShareLinksQueryResult = {
  shares: ShareLinkSummaryDto[];
  isLoading: boolean;
  error: unknown;
  queryKey: QueryKey;
  setSharesData: (
    updater: (prev: ShareLinkSummaryDto[] | undefined) => ShareLinkSummaryDto[] | undefined
  ) => void;
  invalidate: () => void;
};

type ShareInventoryQueryResult<TShare> = ReadStatus & {
  shares: TShare[];
  queryKey: QueryKey;
  invalidate: () => void;
};

type MyShareLinksQueryResult = ShareInventoryQueryResult<ShareLinkInventoryDto>;
type AdminShareLinksQueryResult = ShareInventoryQueryResult<AdminShareLinkInventoryDto>;

export function useShareLinksQuery(recipeId: string | null): ShareLinksQueryResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.shareLinks.list.queryKey({ recipeId: recipeId ?? "" });
  const query = useQuery({
    ...trpc.shareLinks.list.queryOptions({ recipeId: recipeId ?? "" }),
    enabled: !!recipeId,
  });

  const setSharesData = useCallback(
    (
      updater: (prev: ShareLinkSummaryDto[] | undefined) => ShareLinkSummaryDto[] | undefined
    ) => {
      queryClient.setQueryData<ShareLinkSummaryDto[]>(queryKey, updater);
    },
    [queryClient, queryKey]
  );

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey });
  }, [queryClient, queryKey]);

  return {
    shares: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    queryKey,
    setSharesData,
    invalidate,
  };
}

export function useMyShareLinksQuery(): MyShareLinksQueryResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.shareLinks.listMine.queryKey();
  const query = useQuery(trpc.shareLinks.listMine.queryOptions());

  // Told on the maker's own channel, so a link the maker may no longer view still rereads.
  useRealtimeSubscription(trpc.shareLinks.onMyEvent, {
    onEvent: () => void rereadAfterWrite(queryClient, queryKey),
    liveQueryKeys: [queryKey],
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey });
  }, [queryClient, queryKey]);

  return {
    shares: query.data ?? [],
    ...readStatus(query),
    queryKey,
    invalidate,
  };
}

export function useAdminShareLinksQuery(): AdminShareLinksQueryResult {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.shareLinks.listAdmin.queryKey();
  const query = useQuery(trpc.shareLinks.listAdmin.queryOptions());

  return {
    shares: query.data ?? [],
    ...readStatus(query),
    queryKey,
    invalidate: () => void queryClient.invalidateQueries({ queryKey }),
  };
}
