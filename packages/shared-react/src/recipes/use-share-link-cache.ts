"use client";

import { useQueryClient } from "@tanstack/react-query";

import type { ShareLinkTargetDto } from "@norish/shared/contracts";

import { useTRPC } from "../trpc";
import { rereadAfterWrite } from "../trpc/read-status";

/** Each reread starts after the write: a first read under way predates it (`rereadAfterWrite`). */
type ShareLinkCacheHelpers = {
  /** Null rereads every target's list, for an action whose target the caller does not know. */
  invalidateShareLinks: (target: ShareLinkTargetDto | null) => void;
  invalidateMyShareLinks: () => void;
  invalidateAdminShareLinks: () => void;
  invalidateShareLink: (shareId: string) => void;
  removeShareLink: (shareId: string) => void;
};

export function useShareLinkCacheHelpers(): ShareLinkCacheHelpers {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  return {
    invalidateShareLinks: (target) => {
      void rereadAfterWrite(
        queryClient,
        target ? trpc.shareLinks.list.queryKey({ target }) : trpc.shareLinks.list.pathKey()
      );
    },
    invalidateMyShareLinks: () => {
      void rereadAfterWrite(queryClient, trpc.shareLinks.listMine.queryKey());
    },
    invalidateAdminShareLinks: () => {
      void rereadAfterWrite(queryClient, trpc.shareLinks.listAdmin.queryKey());
    },
    invalidateShareLink: (shareId) => {
      void rereadAfterWrite(queryClient, trpc.shareLinks.get.queryKey({ id: shareId }));
    },
    removeShareLink: (shareId) => {
      queryClient.removeQueries({ queryKey: trpc.shareLinks.get.queryKey({ id: shareId }) });
    },
  };
}
