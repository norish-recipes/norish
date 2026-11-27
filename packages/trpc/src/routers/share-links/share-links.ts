import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type {
  ShareLinkDto,
  ShareLinkLifecycleEventDto,
} from "@norish/shared/contracts/dto/share-links";
import { TimerKeywordsSchema, UnitsMapSchema } from "@norish/config/zod/server-config";
import {
  createShareLink,
  deleteShareLink,
  getPublicRecipeView,
  getShareLinkById,
  getShareLinkInventoryByUserId,
  getShareLinkInventoryForAdmin,
  getShareLinksByUserId,
  getShareLinkUrl,
  hasKeptLink,
  reactivateShareLink,
  revokeShareLink,
  toShareLinkSummary,
  updateShareLink,
} from "@norish/db/repositories/share-links";
import {
  getTimerKeywords,
  getUnits,
  isTimersEnabled,
} from "@norish/shared-server/config/server-config-loader";
import { ingredientIconAddresses } from "@norish/shared-server/ingredients/icons";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { recipeAudience } from "@norish/shared-server/realtime/audience";
import { shareLinks } from "@norish/shared-server/realtime/share-links";
import {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  DeleteShareLinkInputSchema,
  GetShareLinkInputSchema,
  ListShareLinksInputSchema,
  PublicRecipeViewSchema,
  ReactivateShareLinkInputSchema,
  ShareLinkCreatedSchema,
  ShareLinkDeleteResultSchema,
  ShareLinkInventorySchema,
  ShareLinkLifecycleEventSchema,
  ShareLinkMutationResultSchema,
  ShareLinkSummarySchema,
  ShareLinkUrlSchema,
  RevokeShareLinkInputSchema,
  UpdateShareLinkInputSchema,
} from "@norish/shared/contracts/zod/share-links";

import { adminProcedure, authedProcedure, sharedRecipeProcedure } from "../../middleware";
import { realtimeSubscription } from "../../realtime-subscription";
import { router } from "../../trpc";
import { assertRecipeAccess } from "../recipes/helpers";

function toShareLinkLifecycleEvent(
  share: Pick<ShareLinkDto, "id" | "recipeId" | "version">,
  type: ShareLinkLifecycleEventDto["type"]
) {
  return ShareLinkLifecycleEventSchema.parse({
    type,
    recipeId: share.recipeId,
    shareId: share.id,
    version: share.version,
  });
}

/** The recipe's audience hears it, and the maker's own devices whether or not they may view it. */
async function emitShareLinkEvent(
  share: Pick<ShareLinkDto, "id" | "recipeId" | "version" | "userId">,
  type: ShareLinkLifecycleEventDto["type"]
) {
  const audience = await recipeAudience(share.recipeId);

  if (audience) {
    await shareLinks.publish(
      "event",
      { kind: type, share: toShareLinkLifecycleEvent(share, type) },
      audience
    );
  }

  await shareLinks.publish(
    "myEvent",
    { kind: type, shareId: share.id },
    { userId: share.userId }
  );
}

async function getOwnedShareOrThrow(ctx: { user: { id: string } }, shareId: string) {
  const share = await getShareLinkById(shareId);

  if (!share || share.userId !== ctx.user.id) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Recipe share not found" });
  }

  return share;
}

async function getShareOrThrow(shareId: string) {
  const share = await getShareLinkById(shareId);

  if (!share) throw new TRPCError({ code: "NOT_FOUND", message: "Recipe share not found" });

  return share;
}

type ShareRow = Awaited<ReturnType<typeof getShareOrThrow>>;

/** A write on a share: a stale one answers the share as it stands, an applied one is announced. */
async function writeShare(
  share: ShareRow,
  write: () => Promise<Awaited<ReturnType<typeof revokeShareLink>>>,
  type: ShareLinkLifecycleEventDto["type"]
) {
  const result = await write();

  if (result.stale || !result.value) {
    return { ...toShareLinkSummary(share), stale: true };
  }

  await emitShareLinkEvent(result.value, type);

  return { ...result.value, stale: false };
}

/** A reactivation of a share; one whose link was not kept can only be deleted. */
function reactivateShare(share: ShareRow, version: number) {
  if (!hasKeptLink(share)) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "A share whose link was not kept can only be deleted",
    });
  }

  return writeShare(share, () => reactivateShareLink(share.id, version), "reactivated");
}

/** A delete of a share, announced unless it was stale. */
async function deleteShare(share: ShareRow, version: number) {
  const result = await deleteShareLink(share.id, version);

  if (!result.stale) await emitShareLinkEvent(share, "deleted");

  return { success: true as const, stale: result.stale };
}

const create = authedProcedure
  .input(CreateShareLinkInputSchema)
  .output(ShareLinkCreatedSchema)
  .mutation(async ({ ctx, input }) => {
    await assertRecipeAccess(ctx, input.recipeId, "edit");

    log.info({ userId: ctx.user.id, recipeId: input.recipeId }, "Creating recipe share");

    const share = await createShareLink(ctx.user.id, input);

    await emitShareLinkEvent(share, "created");

    return share;
  });

const list = authedProcedure
  .input(ListShareLinksInputSchema)
  .output(z.array(ShareLinkSummarySchema))
  .query(async ({ ctx, input }) => {
    await assertRecipeAccess(ctx, input.recipeId, "edit");

    return getShareLinksByUserId(ctx.user.id, input.recipeId);
  });

const listMine = authedProcedure
  .output(z.array(ShareLinkInventorySchema))
  .query(async ({ ctx }) => getShareLinkInventoryByUserId(ctx.user.id));

const get = authedProcedure
  .input(GetShareLinkInputSchema)
  .output(ShareLinkSummarySchema)
  .query(async ({ ctx, input }) => {
    const share = await getOwnedShareOrThrow(ctx, input.id);

    await assertRecipeAccess(ctx, share.recipeId, "edit");

    return toShareLinkSummary(share);
  });

const update = authedProcedure
  .input(UpdateShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getOwnedShareOrThrow(ctx, input.id);

    await assertRecipeAccess(ctx, share.recipeId, "edit");

    return writeShare(share, () => updateShareLink(input), "updated");
  });

const revoke = authedProcedure
  .input(RevokeShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getOwnedShareOrThrow(ctx, input.id);

    await assertRecipeAccess(ctx, share.recipeId, "edit");

    return writeShare(share, () => revokeShareLink(input.id, input.version), "revoked");
  });

const reactivate = authedProcedure
  .input(ReactivateShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getOwnedShareOrThrow(ctx, input.id);

    await assertRecipeAccess(ctx, share.recipeId, "edit");

    return reactivateShare(share, input.version);
  });

// Who made a share and may still edit its recipe may read its link; anyone else gets NOT_FOUND.
const url = authedProcedure
  .input(GetShareLinkInputSchema)
  .output(ShareLinkUrlSchema)
  .query(async ({ ctx, input }) => {
    const share = await getOwnedShareOrThrow(ctx, input.id);

    await assertRecipeAccess(ctx, share.recipeId, "edit");

    return { url: getShareLinkUrl(share) };
  });

const remove = authedProcedure
  .input(DeleteShareLinkInputSchema)
  .output(ShareLinkDeleteResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getOwnedShareOrThrow(ctx, input.id);

    await assertRecipeAccess(ctx, share.recipeId, "edit");

    return deleteShare(share, input.version);
  });

// Share-link moderation: an admin lists and acts on every account's links, across households.
const listAdmin = adminProcedure
  .output(z.array(AdminShareLinkInventorySchema))
  .query(async () => getShareLinkInventoryForAdmin());

const revokeAdmin = adminProcedure
  .input(RevokeShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ input }) => {
    const share = await getShareOrThrow(input.id);

    return writeShare(share, () => revokeShareLink(input.id, input.version), "revoked");
  });

const reactivateAdmin = adminProcedure
  .input(ReactivateShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ input }) => {
    return reactivateShare(await getShareOrThrow(input.id), input.version);
  });

const removeAdmin = adminProcedure
  .input(DeleteShareLinkInputSchema)
  .output(ShareLinkDeleteResultSchema)
  .mutation(async ({ input }) => {
    return deleteShare(await getShareOrThrow(input.id), input.version);
  });

const getShared = sharedRecipeProcedure.output(PublicRecipeViewSchema).query(async ({ ctx }) => {
  const publicRecipe = await getPublicRecipeView(
    ctx.sharedRecipe.share.recipeId,
    ctx.sharedRecipe.token,
    // Each line's icon by address: the public view carries no ids to look one up by.
    ingredientIconAddresses
  );

  if (!publicRecipe) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Shared recipe not found" });
  }

  return publicRecipe;
});

const sharePublicConfig = sharedRecipeProcedure
  .output(
    z.object({
      units: UnitsMapSchema,
      timersEnabled: z.boolean(),
      timerKeywords: TimerKeywordsSchema,
    })
  )
  .query(async () => {
    const [units, timersEnabled, timerKeywords] = await Promise.all([
      getUnits(),
      isTimersEnabled(),
      getTimerKeywords(),
    ]);

    return {
      units,
      timersEnabled,
      timerKeywords,
    };
  });

export const shareLinksProcedures = router({
  create,
  list,
  listMine,
  get,
  update,
  revoke,
  reactivate,
  url,
  delete: remove,
  listAdmin,
  revokeAdmin,
  reactivateAdmin,
  deleteAdmin: removeAdmin,
  getShared,
  publicConfig: sharePublicConfig,
  onEvent: realtimeSubscription(shareLinks, "event"),
  onMyEvent: realtimeSubscription(shareLinks, "myEvent"),
});
