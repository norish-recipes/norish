"use client";

import type { ShareLinkLifecycleEventDto } from "@norish/shared/contracts";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { ShareLinksRealtime } from "@norish/shared/contracts/realtime/share-links";

import { useKeepsCurrent, useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { useShareLinkCacheHelpers } from "./use-share-link-cache";

type ShareLinkSubscriptionCallbacks = {
  onEvent?: (payload: ShareLinkLifecycleEventDto) => void;
};

export function useShareLinkSubscription(
  recipeId: string | null,
  callbacks: ShareLinkSubscriptionCallbacks = {}
) {
  const trpc = useTRPC();
  const {
    invalidateShareLinks,
    invalidateMyShareLinks,
    invalidateAdminShareLinks,
    invalidateShareLink,
    removeShareLink,
  } = useShareLinkCacheHelpers();

  useKeepsCurrent(recipeId ? [trpc.shareLinks.list.queryKey({ recipeId })] : []);

  const handleEvent = (payload: ShareLinkLifecycleEventDto) => {
    // Always invalidate inventory queries so settings pages stay fresh.
    invalidateMyShareLinks();
    invalidateAdminShareLinks();

    if (!recipeId || payload.recipeId !== recipeId) {
      return;
    }

    invalidateShareLinks(payload.recipeId);

    if (payload.type === "deleted") {
      removeShareLink(payload.shareId);
    } else {
      invalidateShareLink(payload.shareId);
    }

    callbacks.onEvent?.(payload);
  };

  // One subscription for every share lifecycle transition; `share.type` says which.
  useRealtimeSubscription<PayloadOf<ShareLinksRealtime, "event">>(trpc.shareLinks.onEvent, {
    enabled: !!recipeId,
    onEvent: (payload) => handleEvent(payload.share),
    liveQueryKeys: [
      trpc.shareLinks.listMine.queryKey(),
      trpc.shareLinks.listAdmin.queryKey(),
      trpc.shareLinks.get.pathKey(),
      ...(recipeId ? [trpc.shareLinks.list.queryKey({ recipeId })] : []),
    ],
  });
}
