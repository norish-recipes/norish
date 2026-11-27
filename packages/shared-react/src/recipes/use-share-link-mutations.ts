"use client";

import { useMutation } from "@tanstack/react-query";

import type {
  CreateShareLinkInputDto,
  ShareLinkCreatedDto,
  ShareLinkTargetDto,
  UpdateShareLinkInputDto,
} from "@norish/shared/contracts";

import { answered } from "../offline/settled";
import { usePlatform } from "../platform/platform";
import { useStaleRefusal, wentThroughFresh } from "../platform/stale-write";
import { useTRPC } from "../trpc";
import { SECRET_ANSWER } from "../trpc/one-time-secret";
import { useShareLinkCacheHelpers } from "./use-share-link-cache";

/** What a share-links table does to a link; each resolves whether its request went through. */
export type ShareLinkMutations = {
  revokeShare: (id: string, version: number) => Promise<boolean>;
  reactivateShare: (id: string, version: number) => Promise<boolean>;
  deleteShare: (id: string, version: number) => Promise<boolean>;
  isRevoking: boolean;
  isReactivating: boolean;
  isDeleting: boolean;
};

type ShareLinkMutationsResult = ShareLinkMutations & {
  createShare: (
    expiresIn?: CreateShareLinkInputDto["expiresIn"]
  ) => Promise<ShareLinkCreatedDto | null>;
  /** Drops the new link from the mutation's result, once its panel closed. */
  forgetCreatedShare: () => void;
  updateShare: (input: UpdateShareLinkInputDto) => void;
  isCreating: boolean;
  isUpdating: boolean;
};

/** Writes on the links to `target`; null, for a list across targets, makes none. */
export function useShareLinkMutations(target: ShareLinkTargetDto | null): ShareLinkMutationsResult {
  const trpc = useTRPC();
  const { toast, showError } = usePlatform();
  const refuseStale = useStaleRefusal();
  const {
    invalidateShareLinks,
    invalidateMyShareLinks,
    invalidateAdminShareLinks,
    invalidateShareLink,
    removeShareLink,
  } = useShareLinkCacheHelpers();

  const invalidateShareCollections = (share: { id: string; target: ShareLinkTargetDto }) => {
    invalidateShareLinks(share.target);
    invalidateMyShareLinks();
    invalidateAdminShareLinks();
    invalidateShareLink(share.id);
  };
  // A failed action rereads the lists: a share whose target was deleted elsewhere answers NOT_FOUND.
  const failed = (context: string) => (error: unknown) => {
    invalidateShareLinks(target);
    invalidateMyShareLinks();
    invalidateAdminShareLinks();
    showError(error, context);
  };

  const createMutation = useMutation(
    trpc.shareLinks.create.mutationOptions({
      ...SECRET_ANSWER,
      onSuccess: (data) => {
        invalidateShareCollections(data);
        toast.show({
          severity: "success",
          title: toast.translate("recipes.sharePanel.createSuccess"),
        });
      },
      onError: (error) => showError(error, "share-link-panel:create"),
    })
  );
  const { mutateAsync: mutateCreateAsync, reset: resetCreate } = createMutation;

  const updateMutation = useMutation(
    trpc.shareLinks.update.mutationOptions({
      onSuccess: (data) => {
        invalidateShareCollections(data);
      },
    })
  );
  const { mutate: mutateUpdate } = updateMutation;

  const revokeMutation = useMutation(
    trpc.shareLinks.revoke.mutationOptions({
      onSuccess: (data) => {
        if (data.stale) refuseStale("share-link-panel:revoke");
        invalidateShareCollections(data);
      },
      onError: failed("share-link-panel:revoke"),
    })
  );
  const { mutateAsync: mutateRevoke } = revokeMutation;

  const reactivateMutation = useMutation(
    trpc.shareLinks.reactivate.mutationOptions({
      onSuccess: (data) => {
        if (data.stale) refuseStale("share-link-panel:reactivate");
        invalidateShareCollections(data);
      },
      onError: failed("share-link-panel:reactivate"),
    })
  );
  const { mutateAsync: mutateReactivate } = reactivateMutation;

  const deleteMutation = useMutation(
    trpc.shareLinks.delete.mutationOptions({
      onSuccess: ({ stale }, variables) => {
        invalidateShareLinks(target);
        invalidateMyShareLinks();
        invalidateAdminShareLinks();
        if (stale) refuseStale("share-link-panel:delete");
        else removeShareLink(variables.id);
      },
      onError: failed("share-link-panel:delete"),
    })
  );
  const { mutateAsync: mutateDelete } = deleteMutation;

  return {
    createShare: async (expiresIn = "forever") => {
      if (!target) {
        return null;
      }

      return answered(mutateCreateAsync({ target, expiresIn }));
    },
    forgetCreatedShare: () => resetCreate(),
    updateShare: (input) => {
      mutateUpdate(input);
    },
    revokeShare: (id, version) => wentThroughFresh(mutateRevoke({ id, version })),
    reactivateShare: (id, version) => wentThroughFresh(mutateReactivate({ id, version })),
    deleteShare: (id, version) => wentThroughFresh(mutateDelete({ id, version })),
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isRevoking: revokeMutation.isPending,
    isReactivating: reactivateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
}
