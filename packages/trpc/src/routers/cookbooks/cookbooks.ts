import { TRPCError } from "@trpc/server";

import {
  addRecipesToCookbook,
  createCookbook,
  deleteCookbookById,
  getCookbookForViewer,
  listCookbooks,
  updateCookbook,
  withMemberSummaries,
} from "@norish/db/repositories/cookbooks";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { saveCookbookImageBytes, sweepCookbookImages } from "@norish/shared-server/media/storage";
import {
  acrossShares,
  cookbookAudience,
  policyAudience,
} from "@norish/shared-server/realtime/audience";
import {
  CookbookCreateInputSchema,
  CookbookDeleteInputSchema,
  CookbookGetInputSchema,
  CookbookListInputSchema,
  CookbookListResultSchema,
  CookbookSummarySchema,
  CookbookUpdateInputSchema,
} from "@norish/shared/contracts/zod";
import { mediaId } from "@norish/shared/lib/recipe-media";

import { formDataInputSchema, getFormDataString } from "../../form-data";
import { authedProcedure, viewerOf } from "../../middleware";
import { router } from "../../trpc";
import { recipeAccess } from "../recipes/helpers";
import { extractAndValidateImage } from "../recipes/images";
import { assertCookbookAccess, emitCookbookEvent } from "./helpers";

const list = authedProcedure
  .input(CookbookListInputSchema)
  .output(CookbookListResultSchema)
  .query(async ({ ctx, input }) => {
    const result = await listCookbooks(viewerOf(ctx), {
      limit: input.limit,
      offset: input.cursor,
      search: input.search,
      sortMode: input.sortMode,
    });

    return {
      cookbooks: result.cookbooks,
      total: result.total,
      nextCursor: input.cursor + input.limit < result.total ? input.cursor + input.limit : null,
    };
  });

const get = authedProcedure
  .input(CookbookGetInputSchema)
  .output(CookbookSummarySchema)
  .query(async ({ ctx, input }) => {
    const cookbook = await getCookbookForViewer(viewerOf(ctx), input.id);

    if (!cookbook) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Cookbook not found" });
    }

    return cookbook;
  });

const create = authedProcedure
  .input(CookbookCreateInputSchema)
  .output(CookbookSummarySchema)
  .mutation(async ({ ctx, input }) => {
    // Use rights on each recipe suffice and no recipe is written (ADR-0027); one gone, unseen or
    // only shared by the time a queued create replays is left out, and the cookbook still lands.
    const access = await recipeAccess(ctx, input.recipeIds, "use");
    const recipeIds = input.recipeIds.filter((recipeId) => access.get(recipeId) === true);

    const created = await createCookbook({
      id: input.id,
      userId: ctx.user.id,
      title: input.title,
    });

    await addRecipesToCookbook(created.id, recipeIds);

    const cookbook = { ...created, memberCount: recipeIds.length };

    log.info({ userId: ctx.user.id, cookbookId: cookbook.id }, "Cookbook created");
    const audience = await acrossShares(await cookbookAudience(cookbook.id));

    await emitCookbookEvent(audience, "created", { cookbook });

    if (recipeIds.length > 0) {
      await emitCookbookEvent(audience, "membershipChanged", {
        cookbookId: cookbook.id,
        recipeIds,
        isMember: true,
      });
    }

    return cookbook;
  });

const update = authedProcedure
  .input(CookbookUpdateInputSchema)
  .output(CookbookSummarySchema.nullable())
  .mutation(async ({ ctx, input }) => {
    await assertCookbookAccess(ctx, input.id, "edit");

    const outcome = await updateCookbook(
      input.id,
      { title: input.title, image: input.image },
      input.version
    );

    if (outcome.stale || !outcome.value) {
      log.info(
        { userId: ctx.user.id, cookbookId: input.id, version: input.version },
        "Ignoring stale cookbook update"
      );

      return null;
    }

    // The member summaries are viewer-scoped, so the echo carries the actor's
    // own view of the updated cookbook rather than a bare row.
    const [cookbook] = await withMemberSummaries(viewerOf(ctx), [outcome.value]);

    if (!cookbook) return null;

    if (input.image !== undefined) await sweepCookbookImages(cookbook.id, input.image);

    log.info({ userId: ctx.user.id, cookbookId: cookbook.id }, "Cookbook updated");
    await emitCookbookEvent(await acrossShares(await cookbookAudience(cookbook.id)), "updated", {
      cookbook,
    });

    return cookbook;
  });

const remove = authedProcedure.input(CookbookDeleteInputSchema).mutation(async ({ ctx, input }) => {
  await assertCookbookAccess(ctx, input.id, "delete");

  const outcome = await deleteCookbookById(input.id, input.version);

  if (outcome.stale) {
    log.info(
      { userId: ctx.user.id, cookbookId: input.id, version: input.version },
      "Ignoring stale cookbook delete"
    );

    return { id: input.id, deleted: false };
  }

  // Deleting a cookbook never touches its recipes; only the membership rows
  // go with it, through the join table's cascade.
  await sweepCookbookImages(input.id);
  log.info({ userId: ctx.user.id, cookbookId: input.id }, "Cookbook deleted");
  // Gone, so its audience is the household the delete took it from.
  if (outcome.value) {
    const audience = await acrossShares(await policyAudience(outcome.value));

    await emitCookbookEvent(audience, "deleted", { id: input.id });
  }

  return { id: input.id, deleted: true };
});

/**
 * Store a cover for a cookbook and hand back its URL. Nothing points at it
 * until an `update` saves it, which also sweeps away uploads never saved.
 */
const uploadImage = authedProcedure.input(formDataInputSchema).mutation(async ({ ctx, input }) => {
  const cookbookId = mediaId(getFormDataString(input, "cookbookId"));

  if (!cookbookId) return { success: false as const, error: "Cookbook ID is required" };

  await assertCookbookAccess(ctx, cookbookId, "edit");

  const validation = await extractAndValidateImage(input);

  if (!validation.success) return validation;

  const url = await saveCookbookImageBytes(validation.bytes, cookbookId);

  log.info({ userId: ctx.user.id, cookbookId, url }, "Cookbook image uploaded");

  return { success: true as const, url };
});

export const cookbooksProcedures = router({
  list,
  get,
  create,
  update,
  remove,
  uploadImage,
});
