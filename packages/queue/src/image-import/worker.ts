/**
 * Image Import Worker
 *
 * Processes image-based recipe import jobs from the queue.
 * Uses AI vision models to extract recipe data from images.
 */

import type { Job } from "bullmq";

import type { ImageImportJobData } from "@norish/queue/contracts/job-types";
import { addRecipeImages, dashboardRecipe, updateRecipeDishColor } from "@norish/db";
import { listCategoryNamesForHousehold } from "@norish/db/repositories/categories";
import { requireQueueApiHandler } from "@norish/queue/api-handlers";
import { createResolvedRecipe } from "@norish/shared-server/ingredients/recipe-lines";
import { createLogger } from "@norish/shared-server/logger";
import { dishColorForImageUrl } from "@norish/shared-server/media/dish-color";
import {
  deleteUnreferencedRecipeFile,
  normalizeOcrImage,
  saveImageBytes,
} from "@norish/shared-server/media/storage";
import { accountAudience } from "@norish/shared-server/realtime/audience";
import { recipes } from "@norish/shared-server/realtime/recipes";
import { matchImportedTags } from "@norish/shared-server/recipes/imported-tags";

import { publishImported } from "../announce-import";
import { createWorker } from "../create-worker";
import { announceUsableRecipe } from "../enrichment/announce";
import { deleteUnstoredRecipeMedia } from "../import-cleanup";
import { importerHouseholdId } from "../importer-household";
import { reportStep } from "../job-steps";
import { QUEUE_NAMES } from "../queue-names";

const log = createLogger("worker:image-import");

/**
 * Process a single image import job.
 */
export async function processImageImportJob(job: Job<ImageImportJobData>): Promise<void> {
  const extractRecipeFromImages = requireQueueApiHandler("extractRecipeFromImages");
  const { recipeId, userId, files } = job.data;

  log.info({ jobId: job.id, recipeId, fileCount: files.length }, "Processing image import job");

  // Emit import started event (shows skeleton)
  const started = await accountAudience(userId);

  if (started) {
    void recipes.publish("importStarted", { recipeId, url: `[${files.length} image(s)]` }, started);
  }

  const householdId = await importerHouseholdId(userId);

  // Normalize sequentially so HEIC/AVIF decoding and EXIF auto-orientation run
  // off the request path and keep peak memory bounded to one photo at a time.
  const normalizedFiles: typeof files = [];

  for (const file of files) {
    try {
      const rawBytes = Buffer.from(file.data, "base64");
      const normalized = await normalizeOcrImage(rawBytes, file.mimeType);

      normalizedFiles.push({
        ...file,
        data: normalized.buffer.toString("base64"),
        mimeType: normalized.mimeType,
      });
    } catch (error) {
      log.error(
        { err: error, recipeId, filename: file.filename },
        "Failed to prepare image for OCR"
      );
      throw error;
    }
  }

  // Vision parsing reads the images; every inference happens afterwards.
  // A failure throws with its own message — extraction, not this worker,
  // knows whether the images held a recipe.
  const parsedRecipe = await extractRecipeFromImages(
    recipeId,
    normalizedFiles,
    await listCategoryNamesForHousehold(householdId)
  );

  // Save the recipe
  await reportStep(job, "saving");
  const created = await createResolvedRecipe(
    recipeId,
    userId,
    await matchImportedTags(householdId, parsedRecipe),
    { userId }
  );
  const createdId = created?.recipeId;

  if (!createdId) {
    throw new Error("Failed to save imported recipe");
  }

  // Save the first uploaded image as the recipe image
  if (normalizedFiles.length > 0) {
    const firstFile = normalizedFiles[0];

    if (!firstFile) {
      return;
    }

    try {
      const imageBytes = Buffer.from(firstFile.data, "base64");
      const imagePath = await saveImageBytes(imageBytes, recipeId);

      try {
        await addRecipeImages(createdId, [{ image: imagePath, order: 0 }]);
      } catch (error) {
        // A file with no row (the recipe erased meanwhile, say) would recreate a swept folder.
        await deleteUnreferencedRecipeFile(imagePath, recipeId);
        throw error;
      }
      // Vision imports store their primary image only here, after the
      // recipe row exists, so the Dish Colour is written the same way.
      await updateRecipeDishColor(createdId, await dishColorForImageUrl(imagePath));
      log.debug({ recipeId: createdId }, "Saved first uploaded image as recipe image");
    } catch (imageError) {
      // Log but don't fail the import if image saving fails
      log.warn({ err: imageError, recipeId: createdId }, "Failed to save uploaded image");
    }
  }

  const dashboardDto = await dashboardRecipe(createdId);

  if (dashboardDto) {
    log.info({ jobId: job.id, recipeId: createdId }, "Image recipe imported successfully");

    // Emit imported event (replaces skeleton with actual recipe)
    // Image import is always AI-based, so no processing will follow - show imported toast
    await publishImported(dashboardDto, { pendingRecipeId: recipeId });
  }

  // Vision parsing is a reader, not an inference step: an image import enters
  // the same enrichment flow as every other creation path.
  await announceUsableRecipe(created, { userId, householdId });

  // A finished import is kept as long as the retention says, but not its
  // images: they are base64 in the job data and would sit in Valkey with it.
  await job.updateData({ ...job.data, files: files.map((file) => ({ ...file, data: "" })) });
}

/**
 * Handle job failure.
 */
async function handleJobFailed(
  job: Job<ImageImportJobData> | undefined,
  error: Error
): Promise<void> {
  if (!job) return;

  const { recipeId, userId, files } = job.data;

  await deleteUnstoredRecipeMedia([recipeId]);

  // Emit failed event (removes skeleton)
  const audience = await accountAudience(userId);

  if (!audience) return;
  void recipes.publish(
    "failed",
    {
      reason: error.message || "Failed to import recipe from images",
      recipeId,
      url: `[${files.length} image(s)]`,
    },
    audience
  );
}

export function startImageImportWorker(): void {
  createWorker(QUEUE_NAMES.IMAGE_IMPORT, processImageImportJob, { onFailed: handleJobFailed });
}
