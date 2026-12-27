import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { PermissionAction } from "@norish/auth/permissions";
import type { CopySource, HouseholdCopy } from "@norish/db/repositories/saved-copies";
import type { PolicyTarget } from "@norish/shared-server/realtime/domain";
import type { AnnouncedShare } from "@norish/shared-server/realtime/share-link-events";
import type {
  SavedCopyDto,
  ShareLinkDto,
  ShareLinkLifecycleEventDto,
  ShareLinkTargetDto,
} from "@norish/shared/contracts/dto/share-links";
import { TimerKeywordsSchema, UnitsMapSchema } from "@norish/config/zod/server-config";
import { getCookbookRow } from "@norish/db/repositories/cookbooks";
import { plannedItemCopyState } from "@norish/db/repositories/planned-items";
import { recipeCopyState } from "@norish/db/repositories/recipes";
import { cookbookCopyState } from "@norish/db/repositories/saved-copies";
import {
  createShareLink,
  deleteShareLink,
  getActiveShareLinkByToken,
  getHouseholdPlannedRecipe,
  getPublicCookbookView,
  getPublicRecipeView,
  getSharedCookbookRecipeIds,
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
  getIngredientWords,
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
  SavedCopySchema,
  SaveSharedCopyInputSchema,
  ShareLinkCreatedSchema,
  ShareLinkDeleteResultSchema,
  ShareLinkInventorySchema,
  ShareLinkMutationResultSchema,
  ShareLinkSummarySchema,
  ShareLinkUrlSchema,
  UpdateShareLinkInputSchema,
} from "@norish/shared/contracts/zod/share-links";
import { spellingRules } from "@norish/shared/lib/spelling-keys";

import type { Context } from "../../context";
import type { AuthedProcedureContext } from "../../middleware";
import { adminProcedure, authedProcedure, shareLinkProcedure } from "../../middleware";
import { realtimeSubscription } from "../../realtime-subscription";
import { publicProcedure, router } from "../../trpc";
import { planFromEntry } from "../calendar/plan-from-entry";
import { assertCookbookAccess, canUseCookbook } from "../cookbooks/helpers";
import { assertRecipeAccess, canUseRecipe } from "../recipes/helpers";
import { saveCookbookCopy, saveRecipeCopies } from "./save-copy";

const sharedNotFound = () => new TRPCError({ code: "NOT_FOUND", message: "Share link not found" });

/** What a save from a link's page copies: the recipe it shows, or the cookbook it names. */
type SaveTarget = { kind: SavedCopyDto["kind"]; id: string };

type SaveContext = Pick<AuthedProcedureContext, "user" | "householdId">;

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
  /** What saving its page copies, `recipeId` naming a recipe inside it; null when nothing. */
  saveTarget: (
    share: ShareLinkDto,
    id: string,
    recipeId: string | null
  ) => Promise<SaveTarget | null>;
};

/** The household's own copy a save answers: its id, and a plan entry's day; or the original
 * itself, which the reader may already use. */
type SavedEntry = { id: string; date?: string; original?: true };

/** A kind a page can save: what the household holds of it, and how it saves its copy. */
type CopyKind = {
  state: (householdId: string, id: string) => Promise<HouseholdCopy<SavedEntry> | null>;
  save: (
    ctx: SaveContext,
    share: ShareLinkDto,
    id: string,
    held: Extract<HouseholdCopy<SavedEntry>, { own: false }>
  ) => Promise<SavedEntry>;
  /** Whether the reader may use the original as it is, so the page opens it instead of saving. */
  usable?: (ctx: { householdId: string }, id: string) => Promise<boolean>;
};

/** A copy saved through this Share Link. */
const viaLink = (share: ShareLinkDto): CopySource => ({ via: "shareLink", shareLinkId: share.id });

/** The reader's household's copy of a recipe a link shows: the one it has, or a new one. */
async function saveSharedRecipe(ctx: SaveContext, share: ShareLinkDto, recipeId: string) {
  const [copy] = await saveRecipeCopies(ctx, [
    { recipeId, savedFrom: { source: viaLink(share), recipeId } },
  ]);

  if (!copy) throw sharedNotFound();

  return copy.recipeId;
}

const SHARE_TARGETS = {
  recipe: {
    audience: recipeAudience,
    assertAccess: assertRecipeAccess,
    saveTarget: async (_share, id, recipeId) => (recipeId === null ? { kind: "recipe", id } : null),
    state: recipeCopyState,
    usable: canUseRecipe,
    // A recipe the household holds is its copy whole.
    save: async (ctx, share, id, held) => ({
      id: held.id ?? (await saveSharedRecipe(ctx, share, id)),
    }),
  },
  cookbook: {
    audience: cookbookAudience,
    assertAccess: assertCookbookAccess,
    saveTarget: async (share, id, recipeId) => {
      if (recipeId === null) return { kind: "cookbook", id };
      const shown = await resolveSharedRecipeId(share, recipeId);

      return shown ? { kind: "recipe", id: shown } : null;
    },
    state: cookbookCopyState,
    usable: canUseCookbook,
    // A cookbook the household holds is returned as it is; a copy never follows the original.
    save: async (ctx, share, id) => {
      const cookbook = await getCookbookRow(id);

      if (!cookbook) throw sharedNotFound();

      return {
        id: await saveCookbookCopy(
          ctx,
          cookbook,
          viaLink(share),
          await getSharedCookbookRecipeIds(share)
        ),
      };
    },
  },
  plannedRecipe: {
    audience: plannedItemAudience,
    // A member of the household whose plan it is on; a note on the plan is never shared.
    assertAccess: async (ctx, id) => {
      if (!(await getHouseholdPlannedRecipe(ctx.householdId, id))) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Planned recipe not found" });
      }
    },
    saveTarget: async (_share, id, recipeId) =>
      recipeId === null ? { kind: "plannedRecipe", id } : null,
    state: plannedItemCopyState,
    // Plans the recipe on the same day and slot: the original while the household may view it,
    // else the household's copy of it. The day is the calendar date the item holds.
    save: async (ctx, share, id, held) => {
      if (held.id) return { id: held.id, date: held.date };
      const planned = await getSharedPlannedRecipe(share);

      if (!planned) throw sharedNotFound();

      return planFromEntry(ctx, { id, ...planned }, () =>
        saveSharedRecipe(ctx, share, planned.recipeId)
      );
    },
  },
} satisfies Record<ShareLinkTargetDto["kind"], ShareTargetKind> &
  Record<SaveTarget["kind"], ShareTargetKind & CopyKind>;

/** The household's copy as a page names it; parsed, so a plan entry's is never without its day. */
function savedCopy(kind: SaveTarget["kind"], entry: SavedEntry): SavedCopyDto {
  return SavedCopySchema.parse({ kind, ...entry });
}

/** A planned recipe's link's recipe, saved alone (Save beside Plan); null for any other link. */
async function plannedRecipeTarget(share: ShareLinkDto): Promise<SaveTarget | null> {
  const planned = await getSharedPlannedRecipe(share);

  return planned ? { kind: "recipe", id: planned.recipeId } : null;
}

/** What a link's page saves, `recipeId` naming a recipe inside it; null when nothing. */
async function linkSaveTarget(share: ShareLinkDto, recipeId: string | null) {
  const link = shareLinkTarget(share);

  return SHARE_TARGETS[link.kind].saveTarget(share, link.id, recipeId);
}

/** What the household holds of `target`, the original when the reader may use it; null when
 * there is nothing to save. */
async function copyStateOf(householdId: string, target: SaveTarget | null) {
  const kind: (ShareTargetKind & CopyKind) | null = target ? SHARE_TARGETS[target.kind] : null;
  const state = target && kind ? await kind.state(householdId, target.id) : null;

  if (!target || !kind || !state) return null;
  if (!state.own && (await kind.usable?.({ householdId }, target.id))) {
    return { target, state: { own: false as const, id: target.id, original: true as const } };
  }

  return { target, state };
}

/** A signed-in reader's Save or Open copy; nothing for anyone signed out or in the sharing household. */
async function sharedCopy(ctx: Context, target: SaveTarget | null) {
  // The request's context reads a signed-in reader's household; a signed-out one has none.
  const householdId = ctx.household?.id;
  const copy = householdId ? await copyStateOf(householdId, target) : null;

  if (!copy || copy.state.own) return null;

  return { saved: copy.state.id ? savedCopy(copy.target.kind, copy.state) : null };
}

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
  .query(async ({ ctx, input }) => {
    const share = await getActiveShareLinkByToken(input.token, { touchLastAccessedAt: true });
    const recipeId = input.recipeId ?? null;

    if (share?.cookbookId && recipeId === null) {
      const cookbook = await getPublicCookbookView(share, input.token);

      if (cookbook) {
        const copy = await sharedCopy(ctx, await linkSaveTarget(share, null));

        return { kind: "cookbook" as const, cookbook, copy };
      }
    }

    if (share?.plannedItemId) {
      // Where the item is now: a move shows its new day and slot.
      const planned = recipeId === null ? await getSharedPlannedRecipe(share) : null;

      if (!planned) throw sharedNotFound();
      const recipe = await readSharedRecipe(input.token, planned.recipeId, false);

      const [copy, recipeCopy] = await Promise.all([
        sharedCopy(ctx, { kind: "plannedRecipe", id: share.plannedItemId }),
        sharedCopy(ctx, { kind: "recipe", id: planned.recipeId }),
      ]);

      // The sharing household's own entry offers nothing, whoever's recipe it plans.
      return {
        kind: "plannedRecipe" as const,
        place: planned.place,
        recipe,
        servings: planned.servings ?? recipe.servings,
        copy,
        recipeCopy: copy ? recipeCopy : null,
      };
    }

    const sharedRecipeId = share ? await resolveSharedRecipeId(share, recipeId) : null;
    const recipe = await readSharedRecipe(input.token, sharedRecipeId, Boolean(share?.cookbookId));
    const copy = share ? await sharedCopy(ctx, await linkSaveTarget(share, recipeId)) : null;

    return { kind: "recipe" as const, recipe, copy };
  });

// The reader's household's own copy of what a link's page shows (a planned recipe's: its plan
// entry, or with `recipeOnly` its recipe), never a second one.
const save = authedProcedure
  .input(SaveSharedCopyInputSchema)
  .output(SavedCopySchema)
  .mutation(async ({ ctx, input }) => {
    const share = await getActiveShareLinkByToken(input.token);
    const saving = !share
      ? null
      : input.recipeOnly
        ? await plannedRecipeTarget(share)
        : await linkSaveTarget(share, input.recipeId ?? null);
    const copy = await copyStateOf(ctx.householdId, saving);

    if (!share || !copy) throw sharedNotFound();
    const { target, state } = copy;

    if (state.own) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "This is already your household's" });
    }
    // The reader may use the original: nothing is copied, and the page opens it.
    if ("original" in state && state.original) return savedCopy(target.kind, state);

    log.info({ userId: ctx.user.id, shareLinkId: share.id, target }, "Saving a shared copy");

    return savedCopy(
      target.kind,
      await SHARE_TARGETS[target.kind].save(ctx, share, target.id, state)
    );
  });

const sharePublicConfig = shareLinkProcedure
  .output(
    z.object({
      units: UnitsMapSchema,
      /** The administrator's size words, folded, for a line's size shown like a unit. */
      sizes: z.array(z.string()),
      timersEnabled: z.boolean(),
      timerKeywords: TimerKeywordsSchema,
    })
  )
  .query(async () => {
    const [units, words, timersEnabled, timerKeywords] = await Promise.all([
      getUnits(),
      getIngredientWords(),
      isTimersEnabled(),
      getTimerKeywords(),
    ]);

    return {
      units,
      sizes: [...spellingRules(null, words).sizes],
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
  save,
  publicConfig: sharePublicConfig,
  onEvent: realtimeSubscription(shareLinks, "event"),
  onMyEvent: realtimeSubscription(shareLinks, "myEvent"),
});
