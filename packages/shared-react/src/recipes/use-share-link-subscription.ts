"use client";

import type { ShareLinkLifecycleEventDto, ShareLinkTargetDto } from "@norish/shared/contracts";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { ShareLinksRealtime } from "@norish/shared/contracts/realtime/share-links";

import { useKeepsCurrent, useRealtimeSubscription } from "../realtime";
import { useTRPC } from "../trpc";
import { useShareLinkCacheHelpers } from "./use-share-link-cache";

/** Keeps one target's links (a recipe, cookbook or planned recipe), and the inventories, current
 * while mounted. */
export function useShareLinkSubscription(target: ShareLinkTargetDto | null) {
  const trpc = useTRPC();
  const {
    invalidateShareLinks,
    invalidateMyShareLinks,
    invalidateAdminShareLinks,
    invalidateShareLink,
    removeShareLink,
  } = useShareLinkCacheHelpers();

  useKeepsCurrent(target ? [trpc.shareLinks.list.queryKey({ target })] : []);

  const handleEvent = (payload: ShareLinkLifecycleEventDto) => {
    // Always invalidate inventory queries so settings pages stay fresh.
    invalidateMyShareLinks();
    invalidateAdminShareLinks();

    if (!target || payload.target.kind !== target.kind || payload.target.id !== target.id) {
      return;
    }

    invalidateShareLinks(payload.target);

    if (payload.type === "deleted") {
      removeShareLink(payload.shareId);
    } else {
      invalidateShareLink(payload.shareId);
    }
  };

  // One subscription for every share lifecycle transition; `share.type` says which.
  useRealtimeSubscription<PayloadOf<ShareLinksRealtime, "event">>(trpc.shareLinks.onEvent, {
    enabled: !!target,
    onEvent: (payload) => handleEvent(payload.share),
    liveQueryKeys: [
      trpc.shareLinks.listMine.queryKey(),
      trpc.shareLinks.listAdmin.queryKey(),
      trpc.shareLinks.get.pathKey(),
      ...(target ? [trpc.shareLinks.list.queryKey({ target })] : []),
    ],
  });
}
