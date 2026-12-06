/**
 * Recipe Import Worker
 *
 * Processes recipe import jobs from the queue.
 */

import type { Job } from "bullmq";

import type { RecipeImportJobData } from "@norish/queue/contracts/job-types";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts";
import { dashboardRecipe, findRecipeIdByUrlForAccount } from "@norish/db";
import { listCategoryNamesForHousehold } from "@norish/db/repositories/categories";
import { getRecipeFull } from "@norish/db/repositories/recipes";
import { getDecryptedTokensByUserId } from "@norish/db/repositories/site-auth-tokens";
import { requireQueueApiHandler } from "@norish/queue/api-handlers";
import { createLogger } from "@norish/shared-server/logger";
import {
  accountAudience,
  acrossShares,
  policyAudience,
} from "@norish/shared-server/realtime/audience";
import { announcePlannedRecipesChanged } from "@norish/shared-server/realtime/calendar-items";
import { recipes } from "@norish/shared-server/realtime/recipes";
import {
  createImportedRecipe,
  reimportRecipe,
} from "@norish/shared-server/recipes/imported-recipe";
import {
  NOT_A_RECIPE_REASON,
  PRIVATE_ADDRESS_REASON,
} from "@norish/shared/contracts/realtime/recipes";
import { ErrorWithDetail } from "@norish/shared/lib/error-extensions";
import { credentialSetsForUrl, rotateCredentialSet } from "@norish/shared/lib/site-auth-tokens";
import { withTimeout } from "@norish/shared/lib/with-timeout";

import { publishImported } from "../announce-import";
import { RECIPE_IMPORT_PROCESSING_TIMEOUT_MS } from "../config";
import {
  createWorker,
  isFinalFailure,
  isUnrecoverableAIFailure,
  unrecoverable,
} from "../create-worker";
import { announceReimportedRecipe, announceUsableRecipe } from "../enrichment/announce";
import { deleteUnstoredRecipeMedia } from "../import-cleanup";
import { importerHouseholdId } from "../importer-household";
import { completeStep, reportStep } from "../job-steps";
import { QUEUE_NAMES } from "../queue-names";

const log = createLogger("worker:recipe-import");

/**
 * Process a single recipe import job.
 * Resolves to the recipe the import ended on, an existing one for a known URL.
 */
async function processImportJob(job: Job<RecipeImportJobData>): Promise<string> {
  const parseRecipeFromUrl = requireQueueApiHandler("parseRecipeFromUrl");
  const { url, recipeId, userId, reimportOf } = job.data;

  log.info(
    { jobId: job.id, url, recipeId, attempt: job.attemptsMade + 1 },
    "Processing recipe import job"
  );

  // A reimport writes over a recipe already in the Library: no pending card, no duplicate check.
  const started = reimportOf ? null : await accountAudience(userId);

  if (started) void recipes.publish("importStarted", { recipeId, url }, started);

  // Check if recipe already exists (policy-aware)
  await reportStep(job, "dedupe-check");
  const existingRecipeId = reimportOf ? null : await findRecipeIdByUrlForAccount(url, userId);

  await completeStep(job, { alreadyExists: existingRecipeId !== null });

  if (existingRecipeId) {
    const dashboardDto = await dashboardRecipe(existingRecipeId);

    if (dashboardDto) {
      log.info({ jobId: job.id, existingRecipeId }, "Recipe already exists, returning existing");

      // Include pendingRecipeId so client can remove the skeleton
      // Show imported toast since no processing will follow for existing recipes
      void recipes.publish(
        "imported",
        {
          recipe: dashboardDto,
          pendingRecipeId: recipeId,
          toast: "imported",
        },
        await policyAudience(dashboardDto.householdId)
      );
    }

    return existingRecipeId;
  }

  // No allergy list is fetched here: extraction reads the source, and allergy
  // detection runs afterwards as its own enrichment kind.

  const householdId = await importerHouseholdId(userId);
  const householdCategories = await listCategoryNamesForHousehold(householdId);
  // One site login per import, and the job records which: an import that dies
  // on an expired or rate-limited account has to be able to name it.
  const sets = credentialSetsForUrl(await getDecryptedTokensByUserId(userId), url);
  const credentials = rotateCredentialSet(sets);

  await reportStep(
    job,
    "parsing",
    credentials
      ? { siteAuth: { account: credentials.account, ofAccounts: sets.length } }
      : undefined
  );
  const parseResult = await withTimeout(
    () =>
      parseRecipeFromUrl(url, recipeId, {
        forceAI: job.data.forceAI,
        tokens: credentials?.tokens,
        householdCategories,
      }),
    RECIPE_IMPORT_PROCESSING_TIMEOUT_MS,
    "Recipe import parsing"
  ).catch(async (error: unknown) => {
    // A parse that fails with what the parser saw (the Python parser's reply
    // and a summary of the page) leaves it on the parsing step, so the job
    // monitor shows why.
    if (error instanceof ErrorWithDetail) await completeStep(job, error.detail);
    // A Decision Model verdict or a refused private address would only repeat on a refetch.
    if (
      error instanceof Error &&
      (error.message === NOT_A_RECIPE_REASON || error.message === PRIVATE_ADDRESS_REASON)
    ) {
      throw unrecoverable(error);
    }

    throw isUnrecoverableAIFailure(error) ? unrecoverable(error) : error;
  });

  log.debug({ parseResult }, "Recipe parse result");
  if (!parseResult.recipe) {
    throw new Error("Failed to parse recipe from URL");
  }

  const incomplete = parseResult.incomplete ? { incomplete: true as const } : {};

  await completeStep(job, {
    usedAI: parseResult.usedAI,
    ...incomplete,
    ...parseResult.parserDiagnostics,
  });

  if (reimportOf) {
    return reimportInPlace(job, reimportOf, householdId, parseResult.recipe);
  }

  await reportStep(job, "saving");
  // The Dish Colour is taken from the image the import just stored.
  const created = await createImportedRecipe(recipeId, userId, householdId, parseResult.recipe);
  const createdId = created?.recipeId;

  if (!createdId) {
    throw new Error("Failed to save imported recipe");
  }

  const dashboardDto = await dashboardRecipe(createdId);

  if (dashboardDto) {
    log.info(
      { jobId: job.id, recipeId: createdId, url, usedAI: parseResult.usedAI },
      "Recipe imported successfully"
    );

    // Import success is terminal here: enrichment is enrolled independently and
    // cannot roll it back, delay it, or change the toast the user sees.
    await publishImported(dashboardDto, { pendingRecipeId: recipeId, ...incomplete });
  }

  await announceUsableRecipe(created, { userId, householdId });

  return createdId;
}

/**
 * Write a reimport over the recipe it refreshes, and tell everyone who may
 * view that recipe. Its lines and steps are the source's now, so the recipe
 * is announced as usable afresh, and automatic enrichment runs as it did when
 * it was first imported.
 */
async function reimportInPlace(
  job: Job<RecipeImportJobData>,
  targetId: string,
  householdId: string,
  parsed: FullRecipeInsertDTO
): Promise<string> {
  const { recipeId, userId, url } = job.data;

  await reportStep(job, "saving", { reimportOf: targetId });
  const written = await reimportRecipe(targetId, userId, householdId, parsed, recipeId);

  if (!written.applied) {
    throw new Error("The recipe to reimport is gone");
  }

  log.info({ jobId: job.id, recipeId: targetId, url }, "Recipe reimported");

  const stored = await getRecipeFull(targetId);

  if (stored) {
    const audience = await acrossShares(await policyAudience(stored.householdId));

    void recipes.publish("updated", { recipe: stored, source: "reimport" }, audience);
    announcePlannedRecipesChanged([targetId]);
  }

  await announceReimportedRecipe(targetId, { userId, householdId });

  return targetId;
}

/**
 * Handle job failure.
 * Emits failed event if this was the final attempt.
 */
async function handleJobFailed(
  job: Job<RecipeImportJobData> | undefined,
  error: Error
): Promise<void> {
  if (!job) return;

  const { url, recipeId, userId, reimportOf } = job.data;
  const isFinal = isFinalFailure(job, error);

  await deleteUnstoredRecipeMedia([recipeId]);

  if (isFinal) {
    // Emit failed event to remove skeleton
    const audience = await accountAudience(userId);

    if (!audience) return;
    void recipes.publish(
      "failed",
      {
        reason: error.message || "Failed to import recipe after multiple attempts",
        // A reimport's failure is the recipe's own, which its page listens for.
        recipeId: reimportOf ?? recipeId,
        url,
      },
      audience
    );
  }
}

// Exported for tests, like the other import workers' processors.
export const processRecipeImportJob = (job: Job<RecipeImportJobData>) =>
  withTimeout(
    () => processImportJob(job),
    RECIPE_IMPORT_PROCESSING_TIMEOUT_MS,
    "Recipe import job"
  );

export function startRecipeImportWorker(): void {
  createWorker(QUEUE_NAMES.RECIPE_IMPORT, processRecipeImportJob, { onFailed: handleJobFailed });
}
