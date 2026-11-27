import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { PermissionAction } from "@norish/auth/permissions";
import type { PolicyTarget } from "@norish/shared-server/realtime/domain";
import type { AnnouncedShare } from "@norish/shared-server/realtime/share-link-events";
import type {
  ShareLinkLifecycleEventDto,
  ShareLinkTargetDto,
} from "@norish/shared/contracts/dto/share-links";
import { TimerKeywordsSchema, UnitsMapSchema } from "@norish/config/zod/server-config";
import {
  createShareLink,
  deleteShareLink,
  getActiveShareLinkByToken,
  getHouseholdPlannedRecipe,
  getPublicCookbookView,
  getPublicRecipeView,
  getSharedPlannedRecipe,
  getShareLinkById,
  getShareLinkInventoryByUserId,
  getShareLinkInventoryForAdmin,
  getShareLinksByUserId,
  getShareLinkUrl,
  hasKeptLink,
  reactivateShareLink,
  resolveSharedRecipeId,
  revokeShareLink,
  sharedRecipePath,
  shareLinkTarget,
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
import {
  cookbookAudience,
  plannedItemAudience,
  recipeAudience,
} from "@norish/shared-server/realtime/audience";
import { publishShareLinkEvent } from "@norish/shared-server/realtime/share-link-events";
import { shareLinks } from "@norish/shared-server/realtime/share-links";
import {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  DeleteShareLinkInputSchema,
  GetShareLinkInputSchema,
  ListShareLinksInputSchema,
  PublicSharedViewSchema,
  ReactivateShareLinkInputSchema,
  ResolveSharedViewInputSchema,
  RevokeShareLinkInputSchema,
  ShareLinkCreatedSchema,
  ShareLinkDeleteResultSchema,
  ShareLinkInventorySchema,
  ShareLinkMutationResultSchema,
  ShareLinkSummarySchema,
  ShareLinkUrlSchema,
  UpdateShareLinkInputSchema,
} from "@norish/shared/contracts/zod/share-links";

import type { AuthedProcedureContext } from "../../middleware";
import { adminProcedure, authedProcedure, shareLinkProcedure } from "../../middleware";
import { realtimeSubscription } from "../../realtime-subscription";
import { publicProcedure, router } from "../../trpc";
import { assertCookbookAccess } from "../cookbooks/helpers";
import { assertRecipeAccess } from "../recipes/helpers";

/** What a link of one kind needs here. */
type ShareTargetKind = {
  /** Whoever may see it, as its household is now; null once it is gone. */
  audience: (id: string) => Promise<PolicyTarget | null>;
  /** Refuses a caller who may not manage a link to it. */
  assertAccess: (
    ctx: AuthedProcedureContext,
    id: string,
    action: PermissionAction
  ) => Promise<unknown>;
};

const SHARE_TARGETS: Record<ShareLinkTargetDto["kind"], ShareTargetKind> = {
  recipe: { audience: recipeAudience, assertAccess: assertRecipeAccess },
  cookbook: { audience: cookbookAudience, assertAccess: assertCookbookAccess },
  plannedRecipe: {
    audience: plannedItemAudience,
    // A member of the household whose plan it is on; a note on the plan is never shared.
    assertAccess: async (ctx, id) => {
      if (!(await getHouseholdPlannedRecipe(ctx.householdId, id))) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Planned recipe not found" });
      }
    },
  },
};

async function emitShareLinkEvent(share: AnnouncedShare, type: ShareLinkLifecycleEventDto["type"]) {
  const { kind, id } = share.target;

  await publishShareLinkEvent(share, type, await SHARE_TARGETS[kind].audience(id));
}

/** A link's maker must still be able to edit what it names to manage it. */
async function assertTargetAccess(
  ctx: AuthedProcedureContext,
  target: ShareLinkTargetDto,
  action: PermissionAction
) {
  await SHARE_TARGETS[target.kind].assertAccess(ctx, target.id, action);
}

/** The caller's own link, while they may still edit what it names. */
async function getManagedShareOrThrow(ctx: AuthedProcedureContext, shareId: string) {
  const share = await getShareLinkById(shareId);

  if (!share || share.userId !== ctx.user.id) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Share link not found" });
  }

  await assertTargetAccess(ctx, shareLinkTarget(share), "edit");

  return share;
}

async function getShareOrThrow(shareId: string) {
  const share = await getShareLinkById(shareId);

  if (!share) throw new TRPCError({ code: "NOT_FOUND", message: "Share link not found" });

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

  if (!result.stale) await emitShareLinkEvent(toShareLinkSummary(share), "deleted");

  return { success: true as const, stale: result.stale };
}

const create = authedProcedure
  .input(CreateShareLinkInputSchema)
  .output(ShareLinkCreatedSchema)
  .mutation(async ({ ctx, input }) => {
    await assertTargetAccess(ctx, input.target, "edit");

    log.info({ userId: ctx.user.id, target: input.target }, "Creating share link");

    const share = await createShareLink(ctx.user.id, input);

    await emitShareLinkEvent(share, "created");

    return share;
  });

const list = authedProcedure
  .input(ListShareLinksInputSchema)
  .output(z.array(ShareLinkSummarySchema))
  .query(async ({ ctx, input }) => {
    await assertTargetAccess(ctx, input.target, "edit");

    return getShareLinksByUserId(ctx.user.id, input.target);
  });

const listMine = authedProcedure
  .output(z.array(ShareLinkInventorySchema))
  .query(async ({ ctx }) => getShareLinkInventoryByUserId(ctx.user.id));

const get = authedProcedure
  .input(GetShareLinkInputSchema)
  .output(ShareLinkSummarySchema)
  .query(async ({ ctx, input }) => {
    const share = await getManagedShareOrThrow(ctx, input.id);

    return toShareLinkSummary(share);
  });

const update = authedProcedure
  .input(UpdateShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getManagedShareOrThrow(ctx, input.id);

    return writeShare(share, () => updateShareLink(input), "updated");
  });

const revoke = authedProcedure
  .input(RevokeShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getManagedShareOrThrow(ctx, input.id);

    return writeShare(share, () => revokeShareLink(input.id, input.version), "revoked");
  });

const reactivate = authedProcedure
  .input(ReactivateShareLinkInputSchema)
  .output(ShareLinkMutationResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getManagedShareOrThrow(ctx, input.id);

    return reactivateShare(share, input.version);
  });

// Who made a share and may still edit its recipe may read its link; anyone else gets NOT_FOUND.
const url = authedProcedure
  .input(GetShareLinkInputSchema)
  .output(ShareLinkUrlSchema)
  .query(async ({ ctx, input }) => {
    const share = await getManagedShareOrThrow(ctx, input.id);

    return { url: getShareLinkUrl(share) };
  });

const remove = authedProcedure
  .input(DeleteShareLinkInputSchema)
  .output(ShareLinkDeleteResultSchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getManagedShareOrThrow(ctx, input.id);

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

const sharedNotFound = () => new TRPCError({ code: "NOT_FOUND", message: "Share link not found" });

/** A shared recipe's public view under the link's token, a cookbook's recipe at its own path. */
async function readSharedRecipe(token: string, recipeId: string | null, inCookbook: boolean) {
  const recipe = recipeId
    ? await getPublicRecipeView(
        recipeId,
        sharedRecipePath(token, inCookbook ? recipeId : null),
        // Each line's icon by address: the public view carries no ids to look one up by.
        ingredientIconAddresses
      )
    : null;

  if (!recipe) throw sharedNotFound();

  return recipe;
}

// A link opens what it names; a cookbook's link also opens each recipe in it now, under its token.
const getShared = publicProcedure
  .input(ResolveSharedViewInputSchema)
  .output(PublicSharedViewSchema)
  .query(async ({ input }) => {
    const share = await getActiveShareLinkByToken(input.token, { touchLastAccessedAt: true });
    const recipeId = input.recipeId ?? null;

    if (share?.cookbookId && recipeId === null) {
      const cookbook = await getPublicCookbookView(share, input.token);

      if (cookbook) return { kind: "cookbook" as const, cookbook };
    }

    if (share?.plannedItemId) {
      // Where the item is now: a move shows its new day and slot.
      const planned = recipeId === null ? await getSharedPlannedRecipe(share) : null;

      if (!planned) throw sharedNotFound();
      const recipe = await readSharedRecipe(input.token, planned.recipeId, false);

      return { kind: "plannedRecipe" as const, place: planned.place, recipe };
    }

    const sharedRecipeId = share ? await resolveSharedRecipeId(share, recipeId) : null;
    const recipe = await readSharedRecipe(input.token, sharedRecipeId, Boolean(share?.cookbookId));

    return { kind: "recipe" as const, recipe };
  });

const sharePublicConfig = shareLinkProcedure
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
