import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { CleanUpScope } from "@norish/queue/ingredient-review/producer";
import { ServerConfigKeys } from "@norish/config/zod/server-config";
import { setConfig } from "@norish/db/repositories/server-config";
import { addFillGapsJobs, isFillGapsRunning } from "@norish/queue/ingredient-fill/producer";
import {
  addCatalogueCleanUpJob,
  isCatalogueCleanUpRunning,
  listCleanUpFoods,
} from "@norish/queue/ingredient-review/producer";
import {
  isAIEnabled,
  isImageGenerationConfigured,
} from "@norish/shared-server/config/server-config-loader";
import { listFillGapsFoods } from "@norish/shared-server/ingredients/nutrition/fill-gaps";
import { trpcLogger as log } from "@norish/shared-server/logger";

import { adminProcedure } from "../../middleware";
import { router } from "../../trpc";

const CleanUpScopeSchema = z.enum(["recipe-foods", "whole-catalogue"] satisfies CleanUpScope[]);

/** How many foods each scope's Clean up catalogue asks about, and whether a run is on. */
const cleanUpCounts = adminProcedure.query(async () => {
  const [recipeFoods, wholeCatalogue] = await Promise.all([
    listCleanUpFoods("recipe-foods"),
    listCleanUpFoods("whole-catalogue"),
  ]);

  return { recipeFoods: recipeFoods.length, wholeCatalogue: wholeCatalogue.length };
});

/** Whether a Clean up catalogue run is on: asked on every visit, so kept apart from the counts. */
const cleanUpRunning = adminProcedure.query(async () => ({
  running: await isCatalogueCleanUpRunning(),
}));

/** Start a Clean up catalogue run, one job on the review queue; answers how many foods it asks about. */
const cleanUp = adminProcedure
  .input(z.object({ scope: CleanUpScopeSchema }))
  .mutation(async ({ input, ctx }) => {
    if (!(await isAIEnabled())) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI is disabled" });
    }
    if (await isCatalogueCleanUpRunning()) {
      throw new TRPCError({ code: "CONFLICT", message: "A clean-up is already running" });
    }
    const queued = await addCatalogueCleanUpJob(input.scope);

    log.info({ userId: ctx.user.id, scope: input.scope, queued }, "Catalogue clean-up queued");

    return { queued };
  });

/** How many listed foods each Fill gaps box fills (icons null where nothing draws). */
const fillGapsCounts = adminProcedure.query(async () => {
  const [foods, canDraw] = await Promise.all([listFillGapsFoods(), isImageGenerationConfigured()]);

  return {
    nutrition: foods.nutrition.length,
    conversions: foods.conversions.length,
    icons: canDraw ? foods.icons.length : null,
  };
});

/** Whether a Fill gaps run is on: asked on every visit, so kept apart from the counts. */
const fillGapsRunning = adminProcedure.query(async () => ({ running: await isFillGapsRunning() }));

/** Start a Fill gaps run over every listed food: a fill job, an icon job, or both. */
const fillGaps = adminProcedure
  .input(z.object({ nutrition: z.boolean(), conversions: z.boolean(), icons: z.boolean() }))
  .mutation(async ({ input, ctx }) => {
    if (!(await isAIEnabled())) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI is disabled" });
    }
    if (input.icons && !(await isImageGenerationConfigured())) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No image provider can draw" });
    }
    if (await isFillGapsRunning()) {
      throw new TRPCError({ code: "CONFLICT", message: "Fill gaps is already running" });
    }
    await addFillGapsJobs(input);

    log.info({ userId: ctx.user.id, ...input }, "Fill gaps queued");
  });

/** Switch the Open Food Facts lookup of codes no household taught on or off. */
const setBarcodeLookup = adminProcedure.input(z.boolean()).mutation(async ({ input, ctx }) => {
  log.info({ userId: ctx.user.id, enabled: input }, "Updating the barcode lookup");
  await setConfig(ServerConfigKeys.BARCODE_LOOKUP_ENABLED, input, ctx.user.id, false);

  return { success: true };
});

export const ingredientCatalogueProcedures = router({
  setBarcodeLookup,
  cleanUpCounts,
  cleanUpRunning,
  cleanUp,
  fillGapsCounts,
  fillGapsRunning,
  fillGaps,
});
