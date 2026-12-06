import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { EntryWriteOptions } from "@norish/db/repositories/list-entries";
import type { LineReadings } from "@norish/shared/lib/line-foods";
import type { RecipeEnrichmentSkipReason } from "@norish/shared/lib/recipe-enrichment";
import { isAIEnabled as checkAIEnabled } from "@norish/auth/permissions";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import {
  dashboardRecipe,
  deleteRecipesByIds,
  FullRecipeInsertSchema,
  getRandomRecipeCandidates,
  getRecipeFull,
  getRecipeHouseholdIds,
  listRecipes,
  RecipeConvertInputSchema,
  RecipeDeleteInputSchema,
  RecipeGetInputSchema,
  RecipeImportInputSchema,
  RecipeImportResultSchema,
  RecipeImportStatusInputSchema,
  RecipeImportStatusSchema,
  RecipeListInputSchema,
  RecipeUpdateInputSchema,
  searchRecipesByName,
  setActiveSystemForRecipe,
  writeConvertedCopy,
} from "@norish/db";
import { listCategoryNamesForHousehold } from "@norish/db/repositories/categories";
import {
  addImageImportJob,
  addImportJob,
  addPasteImportJob,
  enrichRecipe,
  preparePasteImport,
} from "@norish/queue";
import { announceUsableRecipe } from "@norish/queue/enrichment/announce";
import { getRecipeEnrichmentStatus } from "@norish/queue/enrichment/status";
import { readStepProgress } from "@norish/queue/job-steps";
import { getQueues } from "@norish/queue/registry";
import { isVideoParsingEnabled } from "@norish/shared-server/config/server-config-loader";
import { lineReadingsOf } from "@norish/shared-server/ingredients/line-readings";
import { readRecipeNutrition } from "@norish/shared-server/ingredients/nutrition/recipe-nutrition";
import {
  createResolvedRecipe,
  lineHousehold,
  updateResolvedRecipe,
  withResolvedIngredients,
} from "@norish/shared-server/ingredients/recipe-lines";
import { writeResolved } from "@norish/shared-server/ingredients/resolver";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { withDishColor, withDishColorForUpdate } from "@norish/shared-server/media/dish-color";
import { mayUsePendingRecipeId } from "@norish/shared-server/media/pending-recipe-media";
import { deleteRecipeImagesDir, isImageBuffer } from "@norish/shared-server/media/storage";
import {
  acrossShares,
  policyAudience,
  shareAudiences,
} from "@norish/shared-server/realtime/audience";
import { announceSharedPlansChanged } from "@norish/shared-server/realtime/calendar-items";
import { announceListsChanged } from "@norish/shared-server/realtime/list-changes";
import { recipes } from "@norish/shared-server/realtime/recipes";
import { announceRemovedShareLinks } from "@norish/shared-server/realtime/share-link-events";
import { convertRecipeMeasurements } from "@norish/shared-server/recipes/measurement-conversion";
import { selectWeightedRandomRecipe } from "@norish/shared-server/recipes/randomizer";
import { FilterMode, SortOrder } from "@norish/shared/contracts";
import { MAX_OCR_FILES } from "@norish/shared/contracts/uploads";
import { FullRecipeSchema, RecipeListResultSchema } from "@norish/shared/contracts/zod";
import { addBasePath } from "@norish/shared/lib/base-path";
import { isVideoUrl } from "@norish/shared/lib/helpers";
import { ENRICHMENT_KINDS } from "@norish/shared/lib/recipe-enrichment";

import type { UploadedFile } from "../../form-data";
import type { RecipeUserContext } from "./helpers";
import { afterCommit } from "../../after-commit";
import { formDataInputSchema, isUploadedFile } from "../../form-data";
import { authedProcedure, viewerOf } from "../../middleware";
import { router } from "../../trpc";
import {
  announceRecipeUpdated,
  assertRecipeAccess,
  canUseRecipe,
  canViewImportOf,
  findRecipeForViewer,
  handleRecipeError,
  recipeAccess,
  whileCreating,
} from "./helpers";
import {
  randomRecipeInputSchema,
  recipeAutocompleteInputSchema,
  recipeIdInputSchema,
  recipeImportPasteInputSchema,
  recipeImportPasteOutputSchema,
  recipeNutritionOutputSchema,
} from "./recipes-openapi-types";

// Procedures
export const listProcedure = authedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/recipes/search",
      protect: true,
      tags: ["Recipes"],
      summary: "List recipes",
      description:
        "Returns a paginated list of recipes. All filter fields are optional, so you can omit them to fetch the default recipe list.",
      errorResponses: {
        401: "Missing or invalid API credentials",
      },
    },
  })
  .input(RecipeListInputSchema)
  .output(RecipeListResultSchema)
  .query(async ({ ctx, input }) => {
    const {
      cursor,
      limit,
      search,
      searchFields,
      tags,
      filterMode,
      sortMode,
      minRating,
      maxCookingTime,
      categories,
      usable,
    } = input;

    log.debug({ userId: ctx.user.id, cursor, limit }, "Listing recipes");

    const listCtx = viewerOf(ctx);

    const result = await listRecipes(
      listCtx,
      limit,
      cursor,
      search,
      searchFields,
      tags,
      filterMode as FilterMode,
      sortMode as SortOrder,
      minRating,
      maxCookingTime,
      categories,
      { usable }
    );

    log.debug({ count: result.recipes.length, total: result.total }, "Listed recipes");

    return {
      recipes: result.recipes,
      total: result.total,
      nextCursor: cursor + limit < result.total ? cursor + limit : null,
    };
  });

export const getProcedure = authedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/recipes/{id}",
      protect: true,
      tags: ["Recipes"],
      summary: "Get a recipe by ID",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Recipe not found",
      },
    },
  })
  .input(RecipeGetInputSchema)
  .output(FullRecipeSchema)
  .query(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, recipeId: input.id }, "Getting recipe");

    const recipe = await findRecipeForViewer(ctx, input.id);

    if (!recipe) {
      log.warn({ userId: ctx.user.id, recipeId: input.id }, "Recipe not found or not accessible");

      throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
    }

    return recipe;
  });

export const nutritionProcedure = authedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/recipes/{id}/nutrition",
      protect: true,
      tags: ["Recipes"],
      summary: "Get a recipe's nutrition per serving",
      description:
        "The recipe's own Nutrition Information, else the total worked out from its ingredients, as the recipe page shows it.",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Recipe not found",
      },
    },
  })
  .input(RecipeGetInputSchema)
  .output(recipeNutritionOutputSchema)
  .query(async ({ ctx, input }) => {
    const recipe = await findRecipeForViewer(ctx, input.id);

    if (!recipe) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
    }

    return await readRecipeNutrition(recipe, { householdId: ctx.householdId });
  });

/**
 * How the reader uses these recipes' lines that name a food outside their catalogue (ADR-0042):
 * the pantry, the list and the nutrition read them so. A recipe out of view reads nothing.
 */
const lineReadingsProcedure = authedProcedure
  .input(z.object({ recipeIds: z.array(z.uuid()).max(50) }))
  .query(async ({ ctx, input }): Promise<LineReadings> => {
    const viewable = [...(await recipeAccess(ctx, input.recipeIds, "view")).keys()];

    return await lineReadingsOf(ctx.householdId, { of: "recipes", ids: viewable });
  });

export const getEditableProcedure = authedProcedure
  .input(RecipeGetInputSchema)
  .output(FullRecipeSchema)
  .query(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, recipeId: input.id }, "Getting editable recipe");

    const recipe = await getRecipeFull(input.id);

    if (!recipe) {
      log.warn({ userId: ctx.user.id, recipeId: input.id }, "Editable recipe not found");

      throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
    }

    await assertRecipeAccess(ctx, input.id, "edit");

    return recipe;
  });

async function assertAIEnabled() {
  if (!(await checkAIEnabled())) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI features are disabled" });
  }
}

/** Store a created recipe and announce it; `entryOptions` says whether its names make entries. */
async function applyRecipeCreate(
  ctx: RecipeUserContext,
  input: z.infer<typeof FullRecipeInsertSchema>,
  entryOptions: EntryWriteOptions
) {
  const recipeId = input.id ?? randomUUID();

  log.info(
    { userId: ctx.user.id, recipeName: input.name, recipeId, providedId: input.id },
    "Creating recipe"
  );
  log.debug({ recipe: input }, "Full recipe data");

  // The id is answered once the recipe is stored, so media uploaded with it lands on the recipe.
  // The Dish Colour comes from the image it is stored with, overwriting what the client sent.
  const created = await whileCreating(recipeId, async () => {
    // Files another account uploaded for this id are not this create's to take.
    if (input.id && !(await mayUsePendingRecipeId(recipeId, ctx.user.id, "create"))) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Not found" });
    }

    return createResolvedRecipe(
      recipeId,
      ctx.user.id,
      await withDishColor(input),
      { userId: ctx.user.id },
      { entryOptions }
    );
  }).catch((err: unknown) => {
    log.error({ err, userId: ctx.user.id, recipeId }, "Failed to create recipe");
    throw err;
  });

  if (!created) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to create recipe" });
  }

  // Stored: a failure from here on only logs, so no client drops a recipe that exists.
  void afterCommit(ctx, "announcing the created recipe", async () => {
    const dashboardDto = await dashboardRecipe(created.recipeId);

    if (dashboardDto) {
      log.info({ userId: ctx.user.id, recipeId: created.recipeId }, "Recipe created");
      const audience = await acrossShares(await policyAudience(dashboardDto.householdId));

      void recipes.publish("created", { recipe: dashboardDto }, audience);
    }

    // A manually created recipe enters the same automatic flow as an
    // import: importing is not a prerequisite for automation.
    await announceUsableRecipe(created, {
      userId: ctx.user.id,
      householdId: ctx.householdId,
    });
  });

  return recipeId;
}

export const createRecipeProcedure = authedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/recipes",
      protect: true,
      tags: ["Recipes"],
      summary: "Create a recipe",
      description:
        "Creates a recipe directly from structured recipe data without parser transformation. Responds after the recipe is stored and returns an error if storing fails. Repeating a create with an ID already created by the same user returns that recipe's ID.",
      errorResponses: {
        401: "Missing or invalid API credentials",
      },
    },
  })
  .input(FullRecipeInsertSchema)
  .output(z.uuid())
  .mutation(({ ctx, input }) => applyRecipeCreate(ctx, input, { createEntries: true }));

// The editors' create: it attaches the entries their pickers made, and creates none itself.
const create = authedProcedure
  .input(FullRecipeInsertSchema)
  .output(z.uuid())
  .mutation(({ ctx, input }) => applyRecipeCreate(ctx, input, { createEntries: false }));

/** Apply an edit and announce it; a stale `version` changes nothing and returns no recipe. */
async function applyRecipeUpdate(
  ctx: RecipeUserContext,
  { id, data, version }: z.infer<typeof RecipeUpdateInputSchema>,
  entryOptions: EntryWriteOptions
) {
  log.info({ userId: ctx.user.id, recipeId: id }, "Updating recipe");
  log.debug({ recipe: data }, "Full recipe data");

  await assertRecipeAccess(ctx, id, "edit");

  // An edit that touches the media recomputes the Dish Colour from what
  // the recipe now shows; one that does not leaves the colour alone.
  const result = await updateResolvedRecipe(
    id,
    ctx.user.id,
    await withDishColorForUpdate(data),
    { userId: ctx.user.id },
    version,
    entryOptions
  );

  if (result.stale) {
    log.info({ userId: ctx.user.id, recipeId: id, version }, "Ignoring stale recipe update");

    return { recipe: null, stale: true, version: null };
  }

  log.info({ userId: ctx.user.id, recipeId: id }, "Recipe updated");
  const updatedRecipe = await afterCommit(ctx, "announcing the recipe", () =>
    announceRecipeUpdated(ctx, id)
  );

  return { recipe: updatedRecipe ?? null, stale: false, version: result.value };
}

// Answers once stored, with the stored version; a failure rejects, so the client rolls back.
// The editors' save: it attaches the entries their pickers created, and creates none itself.
const update = authedProcedure.input(RecipeUpdateInputSchema).mutation(async ({ ctx, input }) => {
  const result = await applyRecipeUpdate(ctx, input, { createEntries: false }).catch(
    (err: unknown) => {
      log.error({ err, userId: ctx.user.id, recipeId: input.id }, "Failed to update recipe");
      throw err;
    }
  );

  return { stale: result.stale, version: result.version };
});

export const updateRecipeProcedure = authedProcedure
  .meta({
    openapi: {
      method: "PATCH",
      path: "/recipes/{id}",
      protect: true,
      tags: ["Recipes"],
      summary: "Edit a recipe",
      description:
        "Send only the fields to change in `data`; a list you send (`recipeIngredients`, `steps`, `tags`, `cuisines`, `images`, `videos`) replaces the stored one. Send the recipe's current `version` from Get a recipe. If it no longer matches, nothing changes and the response has `stale: true`: fetch the recipe again and retry.",
      errorResponses: {
        401: "Missing or invalid API credentials",
        403: "No permission to edit this recipe",
        404: "Recipe not found",
      },
    },
  })
  .input(RecipeUpdateInputSchema)
  .output(z.object({ recipe: FullRecipeSchema.nullable(), stale: z.boolean() }))
  .mutation(async ({ ctx, input }) => {
    if (!(await findRecipeForViewer(ctx, input.id))) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
    }

    return applyRecipeUpdate(ctx, input, { createEntries: true });
  });

/**
 * Delete each recipe on its own: skipped if not permitted, kept if edited since, done if gone,
 * so a Replay after others changed the data still succeeds.
 */
const deleteProcedure = authedProcedure
  .input(RecipeDeleteInputSchema)
  .mutation(async ({ ctx, input }) => {
    log.info({ userId: ctx.user.id, count: input.recipes.length }, "Deleting recipes");

    const access = await recipeAccess(
      ctx,
      input.recipes.map((recipe) => recipe.id),
      "delete"
    );
    const permitted = input.recipes.filter((recipe) => access.get(recipe.id) === true);
    // One gone, or out of view, is not in the map and answers as deleted; nothing is touched.
    const absent = input.recipes.filter((recipe) => !access.has(recipe.id)).map(({ id }) => id);

    const households = await getRecipeHouseholdIds(permitted.map(({ id }) => id));
    const {
      deletedIds: removed,
      staleIds,
      removedShareLinks,
      changedPlans,
    } = await deleteRecipesByIds(permitted);

    // Only once the rows are gone: a kept recipe still needs its images.
    await Promise.all(removed.map((id) => deleteRecipeImagesDir(id)));

    if (removed.length > 0) {
      log.info({ userId: ctx.user.id, count: removed.length }, "Recipes deleted");
    }
    // Each recipe's own household, as it was before the delete, hears of it, whoever deleted it.
    for (const householdId of new Set(removed.flatMap((id) => households.get(id) ?? []))) {
      void recipes.publish(
        "deleted",
        { ids: removed.filter((id) => households.get(id) === householdId) },
        await acrossShares(await policyAudience(householdId))
      );
      // Its entries count one recipe fewer.
      await announceListsChanged(householdId);
    }

    // Their plan entries went too, and the links those had.
    await announceRemovedShareLinks(removedShareLinks);
    announceSharedPlansChanged(changedPlans);

    if (staleIds.length > 0) {
      log.info({ userId: ctx.user.id, recipeIds: staleIds }, "Kept recipes edited elsewhere");
      void recipes.publish("deleteKept", { ids: staleIds }, { userId: ctx.user.id });
    }

    const deletedIds = [...removed, ...absent];

    return { deletedIds, staleIds };
  });

/**
 * A video recipe can only be extracted with AI, and the video pipeline
 * downloads and may transcribe before extraction runs. Refuse before
 * dispatching so a doomed import costs nothing and fails in the caller's
 * hands rather than in a queued job the user watches time out.
 */
async function assertVideoImportAllowed(url: string): Promise<void> {
  if (!isVideoUrl(url)) return;

  if (!(await checkAIEnabled())) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "Video imports use AI to extract the recipe, and AI features are not enabled. Enable AI in the admin settings.",
    });
  }

  if (!(await isVideoParsingEnabled())) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Video recipe parsing is not enabled. Enable it in the admin settings.",
    });
  }
}

export const importFromUrlProcedure = authedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/recipes/import/url",
      protect: true,
      tags: ["Recipe Imports"],
      summary: "Queue a recipe import from a URL",
      errorResponses: {
        401: "Missing or invalid API credentials",
        409: "An import of this recipe is already in flight",
        412: "The URL is a video and AI or video parsing is not enabled",
      },
    },
  })
  .input(RecipeImportInputSchema.extend({ forceAI: z.boolean().optional() }))
  .output(RecipeImportResultSchema)
  .mutation(async ({ ctx, input }) => {
    const { url, forceAI } = input;
    const recipeId = randomUUID();

    await assertVideoImportAllowed(url);

    // Add job to queue - returns conflict status if duplicate in queue
    const queues = getQueues();
    const result = await addImportJob(queues.recipeImport, {
      url,
      recipeId,
      userId: ctx.user.id,
      householdId: ctx.householdId,
      forceAI,
    });

    // Already holding the recipe is an answer, not a failure: return the one
    // the caller was reaching for, so it can be opened rather than reported.
    if (result.status === "exists") {
      return { recipeId: result.existingRecipeId, status: "exists" as const };
    }

    // An import already in flight has no recipe to offer yet, so this stays a
    // conflict — there is nothing for the caller to open.
    if (result.status === "duplicate") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An import of this recipe is already in flight",
      });
    }

    return {
      recipeId,
      status: "queued" as const,
      statusUrl: addBasePath(`/api/v1/recipes/import/status/${recipeId}`),
    };
  });

/**
 * Import a recipe's source again and write it over the recipe: a reimport,
 * for a recipe imported from a link, to pick up a changed page or this
 * server's import settings as they are now. It replaces the recipe's lines,
 * steps and wording, so it is for those who may edit the recipe. The page is
 * parsed under a fresh id and the worker moves its media in; the recipe's
 * own events carry the result, as its `updated`, or `failed` naming it.
 */
const reimport = authedProcedure
  .input(z.object({ recipeId: z.uuid(), forceAI: z.boolean().optional() }))
  .mutation(async ({ ctx, input }) => {
    const { recipeId, forceAI } = input;
    const recipe = await getRecipeFull(recipeId);

    if (!recipe) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
    }

    await assertRecipeAccess(ctx, recipeId, "edit");

    if (!recipe.url) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Only a recipe imported from a link can be reimported",
      });
    }

    await assertVideoImportAllowed(recipe.url);

    log.info({ userId: ctx.user.id, recipeId, url: recipe.url }, "Queueing recipe reimport");

    const result = await addImportJob(getQueues().recipeImport, {
      url: recipe.url,
      recipeId: randomUUID(),
      userId: ctx.user.id,
      householdId: ctx.householdId,
      forceAI,
      reimportOf: recipeId,
    });

    if (result.status !== "queued") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This recipe is already being reimported",
      });
    }

    return { status: "queued" as const };
  });

export const importStatusProcedure = authedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/recipes/import/status/{recipeId}",
      protect: true,
      tags: ["Recipe Imports"],
      summary: "Get status of a queued recipe import",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Import job or recipe not found",
      },
    },
  })
  .input(RecipeImportStatusInputSchema)
  .output(RecipeImportStatusSchema)
  .query(async ({ ctx, input }) => {
    const queue = getQueues().recipeImport;
    let job = await queue.getJob(input.recipeId);
    const canView = job && (await canViewImportOf(ctx, job.data.userId));

    if (job && canView) {
      let state = await job.getState();
      const deadline = Date.now() + (input.wait ?? 0) * 1000;

      // The job is re-read each tick: its progress, failure and result are a snapshot.
      while (job && !isSettled(state) && Date.now() < deadline) {
        await sleep(Math.min(deadline - Date.now(), 500));
        job = await queue.getJob(input.recipeId);
        state = job ? await job.getState() : "unknown";
      }

      if (job && state !== "unknown") {
        const status = {
          recipeId: input.recipeId,
          url: job.data.url,
          step: readStepProgress(job.progress)?.step ?? null,
          error: null,
          recipe: null,
        };

        if (state === "failed") {
          return {
            ...status,
            status: "failed" as const,
            error: job.failedReason || "Recipe import failed",
          };
        }

        if (state === "completed") {
          // A URL already in the library ends the import on that recipe.
          const importedId = typeof job.returnvalue === "string" ? job.returnvalue : input.recipeId;
          // A recipe gone out of view, or seen only through a share, is not named.
          const viewable = await canUseRecipe(ctx, importedId);

          return {
            ...status,
            status: "completed" as const,
            recipe: viewable ? await dashboardRecipe(importedId) : null,
          };
        }

        return {
          ...status,
          status: state === "active" ? ("active" as const) : ("waiting" as const),
        };
      }
    }

    // Jobs leave the queue's history, so a finished import is read from its own recipe.
    const accessibleRecipe = await findRecipeForViewer(ctx, input.recipeId, "use");

    if (accessibleRecipe) {
      return {
        recipeId: input.recipeId,
        url: accessibleRecipe.url ?? undefined,
        status: "completed" as const,
        step: null,
        error: null,
        recipe: await dashboardRecipe(input.recipeId),
      };
    }

    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Import job or recipe not found",
    });
  });

function isSettled(state: string): boolean {
  return state === "completed" || state === "failed" || state === "unknown";
}

const convertMeasurements = authedProcedure
  .input(RecipeConvertInputSchema)
  .mutation(({ ctx, input }) => {
    const { recipeId, targetSystem, version, withAI } = input;

    log.info(
      { userId: ctx.user.id, recipeId, targetSystem, withAI },
      "Converting recipe measurements"
    );

    // A stale conversion settles too, so a reader who missed the edit stops waiting on it.
    const publishConverted = async (stale: boolean) => {
      if (stale)
        log.info({ userId: ctx.user.id, recipeId, version }, "Ignoring stale recipe conversion");
      const recipe = await getRecipeFull(recipeId);

      if (!recipe) return;

      void recipes.publish(
        "converted",
        { recipe, conversion: { target: targetSystem, withAI, version }, stale },
        await policyAudience(recipe.householdId)
      );
      // A conversion asked is the household's own: a receiving household hears only the recipe.
      for (const shared of await shareAudiences(recipe.householdId)) {
        void recipes.publish("updated", { recipe }, shared);
      }
    };

    (async () => {
      if (withAI) await assertAIEnabled();
      await assertRecipeAccess(ctx, recipeId, "edit");

      return getRecipeFull(recipeId);
    })()
      .then((recipe) => {
        if (!recipe) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Recipe not found",
          });
        }

        if (recipe.recipeIngredients.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Recipe has no ingredients to convert",
          });
        }

        return recipe;
      })
      .then(async (recipe) => {
        const original = recipe.originalSystem ?? recipe.systemUsed;
        const hasCopy = recipe.recipeIngredients.some((ri) => ri.systemUsed === targetSystem);

        // The original is only ever switched back to, and without AI a copy
        // already there is kept as it is.
        if (targetSystem === original || (hasCopy && !withAI)) {
          const result = await setActiveSystemForRecipe(recipe.id, targetSystem, version);

          await publishConverted(result.stale);

          return;
        }

        // Every conversion starts from the original, never from a copy of it.
        const source = {
          ...recipe,
          systemUsed: original,
          recipeIngredients: recipe.recipeIngredients.filter((ri) => ri.systemUsed === original),
          steps: recipe.steps.filter((s) => s.systemUsed === original),
        };

        // Lines stored under another system than the recipe says would leave
        // nothing to convert, and writing nothing would delete them.
        if (source.recipeIngredients.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Recipe has no ingredients in its original system",
          });
        }

        const converted = await (
          withAI
            ? import("@norish/shared-server/ai/enrichment/unit-converter").then(
                ({ convertRecipeDataWithAI }) => convertRecipeDataWithAI(source, targetSystem)
              )
            : convertRecipeMeasurements(source, targetSystem, { householdId: ctx.householdId })
        ).catch((error: unknown) => {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              error instanceof Error ? error.message : "Conversion failed, please try again.",
          });
        });

        const steps = converted.steps.map((s) => ({
          ...s,
          recipeId: recipe.id,
          systemUsed: targetSystem,
        }));

        const ingredients = converted.ingredients.map((i) => ({
          ...i,
          recipeId: recipe.id,
          systemUsed: targetSystem,
        }));

        const result = await writeResolved(
          async () =>
            withResolvedIngredients(
              { recipeIngredients: ingredients },
              { userId: ctx.user.id, householdId: await lineHousehold(ctx.user.id, recipe.id) }
            ),
          (resolved) =>
            writeConvertedCopy(
              recipe.id,
              { from: original, to: targetSystem },
              version,
              steps,
              resolved.recipeIngredients,
              resolved.ingredientResolutions
            )
        );

        if (!result.stale)
          log.info({ userId: ctx.user.id, recipeId, withAI }, "Recipe measurements converted");
        await publishConverted(result.stale);
      })
      .catch((err) => handleRecipeError(ctx, err, "convert recipe measurements", { recipeId }));

    return { success: true };
  });

const autocomplete = authedProcedure
  .input(recipeAutocompleteInputSchema)
  .query(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, query: input.query }, "Searching recipes for autocomplete");

    const listCtx = viewerOf(ctx);

    const results = await searchRecipesByName(listCtx, input.query, 10);

    return results;
  });

const getRandomRecipe = authedProcedure
  .input(randomRecipeInputSchema)
  .query(async ({ ctx, input }) => {
    const listCtx = viewerOf(ctx);

    let candidates = await getRandomRecipeCandidates(listCtx, input.category);

    if (candidates.length <= 1 && input.category) {
      candidates = await getRandomRecipeCandidates(listCtx, undefined);
    }

    const selected = selectWeightedRandomRecipe(candidates);

    if (!selected) {
      return null;
    }

    return { id: selected.id, name: selected.name, image: selected.image };
  });

const importFromImagesProcedure = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }) => {
    await assertAIEnabled();

    const uploads: UploadedFile[] = [];

    input.forEach((value, key) => {
      if (key.startsWith("file") && isUploadedFile(value)) uploads.push(value);
    });

    if (uploads.length > MAX_OCR_FILES) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Too many files" });
    }

    if (uploads.some((upload) => upload.size > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE)) {
      throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "A file is too large" });
    }

    const files = await Promise.all(
      uploads.map(async (upload) => {
        const buffer = Buffer.from(await upload.arrayBuffer());

        if (!isImageBuffer(buffer)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "A file is not an image" });
        }

        return { data: buffer.toString("base64"), mimeType: upload.type, filename: upload.name };
      })
    );

    if (files.length === 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "No files provided",
      });
    }

    const recipeId = randomUUID();

    log.info(
      { userId: ctx.user.id, fileCount: files.length, recipeId },
      "Processing image import request"
    );

    const queues = getQueues();
    const result = await addImageImportJob(queues.imageImport, {
      recipeId,
      userId: ctx.user.id,
      files,
    });

    if (result.status === "duplicate") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This import is already in progress",
      });
    }

    return recipeId;
  });

export const importFromPasteProcedure = authedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/recipes/import/paste",
      protect: true,
      tags: ["Recipe Imports"],
      summary: "Queue a recipe import from pasted text",
      errorResponses: {
        401: "Missing or invalid API credentials",
        409: "This import is already in progress",
      },
    },
  })
  .input(recipeImportPasteInputSchema)
  .output(recipeImportPasteOutputSchema)
  .mutation(async ({ ctx, input }) => {
    const preparedImport = await preparePasteImport(
      input.text,
      input.forceAI,
      await listCategoryNamesForHousehold(ctx.householdId)
    );

    log.info(
      { userId: ctx.user.id, recipeIds: preparedImport.recipeIds, textLength: input.text.length },
      "Processing paste import request"
    );

    const queues = getQueues();
    const result = await addPasteImportJob(queues.pasteImport, {
      ...preparedImport,
      userId: ctx.user.id,
    });

    if (result.status === "duplicate") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This import is already in progress",
      });
    }

    return { recipeIds: preparedImport.recipeIds };
  });

/**
 * Manual Recipe Enrichment.
 *
 * One mutation per kind — there is deliberately no "run all" action, because a
 * recipe editor asking for categories should not also spend an AI request on
 * tags. Availability depends on global AI enablement and edit permission only;
 * the automatic switches are enrollment policy, not an availability check.
 */
const requestEnrichment = authedProcedure
  .input(z.object({ recipeId: z.uuid(), kind: z.enum(ENRICHMENT_KINDS) }))
  .mutation(async ({ ctx, input }) => {
    const { recipeId, kind } = input;

    log.info({ userId: ctx.user.id, recipeId, kind }, "Requesting Recipe Enrichment");

    await assertAIEnabled();

    const recipe = await getRecipeFull(recipeId);

    if (!recipe) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Recipe not found" });
    }

    // Viewing a recipe never grants permission to change it through AI.
    await assertRecipeAccess(ctx, recipeId, "edit");

    const [result] = await enrichRecipe(
      {
        recipeId,
        userId: ctx.user.id,
        householdId: ctx.householdId,
      },
      { origin: "manual", kind }
    );

    if (!result || result.status === "failed-to-queue") {
      // A manual request that could not be enrolled is reported immediately, so
      // the requester knows the action did not start.
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not start this enrichment. Please try again.",
      });
    }

    if (result.status === "duplicate") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This enrichment is already running for this recipe",
      });
    }

    if (result.status === "skipped") {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: ENRICHMENT_SKIP_MESSAGES[result.reason],
      });
    }

    return { success: true };
  });

const ENRICHMENT_SKIP_MESSAGES: Record<RecipeEnrichmentSkipReason, string> = {
  "ai-disabled": "AI features are disabled",
  "recipe-unavailable": "Recipe not found",
  // Never reached for a manual request; present so the mapping stays total.
  "automatic-disabled": "This enrichment does not run automatically",
  "insufficient-input": "This recipe does not have enough information for that enrichment",
  "no-household-allergies": "No allergies configured for your household",
  "supplied-data-present": "This recipe already has that information",
  "no-image-provider": "No image provider is configured on this server",
};

/**
 * Authoritative lifecycle read for every enrichment kind.
 *
 * Clients use this on mount, refocus, and reconnect to converge on current
 * state, which is why no periodic enrichment polling is needed.
 */
const enrichmentStatus = authedProcedure
  .input(recipeIdInputSchema)
  .query(async ({ ctx, input }) => {
    // Permission-aware: status must not disclose a recipe the caller cannot see.
    await assertRecipeAccess(ctx, input.recipeId, "view");
    // A shared recipe's runs are its owners' own: every kind reads idle.
    if (!(await canUseRecipe(ctx, input.recipeId))) {
      return {
        recipeId: input.recipeId,
        kinds: ENRICHMENT_KINDS.map((kind) => ({
          kind,
          state: "idle" as const,
          origin: null,
          runId: null,
          runSequence: null,
        })),
      };
    }

    return await getRecipeEnrichmentStatus(input.recipeId);
  });

export const recipesProcedures = router({
  list: listProcedure,
  get: getProcedure,
  nutrition: nutritionProcedure,
  lineReadings: lineReadingsProcedure,
  getEditable: getEditableProcedure,
  create,
  update,
  delete: deleteProcedure,
  importFromUrl: importFromUrlProcedure,
  reimport,
  importStatus: importStatusProcedure,
  importFromImages: importFromImagesProcedure,
  importFromPaste: importFromPasteProcedure,
  convertMeasurements,
  requestEnrichment,
  enrichmentStatus,
  autocomplete,
  getRandomRecipe,
});
