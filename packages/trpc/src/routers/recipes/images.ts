import { z } from "zod";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import {
  addRecipeImages,
  countRecipeImages,
  deleteRecipeImageById,
  getRecipeHouseholdIds,
  getRecipeImageById,
} from "@norish/db/repositories/recipes";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { refreshDishColorForRecipe } from "@norish/shared-server/media/dish-color";
import {
  deleteImageByUrl,
  deleteStepImageByUrl,
  deleteUnreferencedRecipeFile,
  isValidImageBuffer,
  saveImageBytes,
  saveStepImageBytes,
} from "@norish/shared-server/media/storage";
import { ALLOWED_IMAGE_MIME_SET, isAcceptedImageMimeOrExt } from "@norish/shared/contracts";
import { DeleteRecipeImageInputSchema, MAX_RECIPE_IMAGES } from "@norish/shared/contracts/zod";
import { mediaId } from "@norish/shared/lib/recipe-media";

import type { FormDataInput, UploadedFile } from "../../form-data";
import { afterCommit } from "../../after-commit";
import { formDataInputSchema, getUploadedFile } from "../../form-data";
import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";
import {
  announceRecipeUpdated,
  assertRecipeAccess,
  assertRecipeMediaAccess,
  createSettled,
  recipeIdOfMediaUrl,
  releaseRecipeMediaClaim,
} from "./helpers";

// --- Shared Helpers ---

type ImageValidationResult =
  { success: true; file: UploadedFile; bytes: Buffer } | { success: false; error: string };

/**
 * Extract and validate image file from FormData.
 * Consolidates all the repetitive validation logic.
 */
export async function extractAndValidateImage(
  formData: FormDataInput
): Promise<ImageValidationResult> {
  const file = getUploadedFile(formData, "image");

  if (!file) {
    return { success: false, error: "No image file provided" };
  }

  if (!isAcceptedImageMimeOrExt(file, ALLOWED_IMAGE_MIME_SET)) {
    return {
      success: false,
      error: "Invalid file type. Only JPEG, PNG, WebP, AVIF, and HEIC/HEIF images are allowed.",
    };
  }

  if (file.size > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
    const maxMB = Math.round(SERVER_CONFIG.MAX_IMAGE_FILE_SIZE / 1024 / 1024);

    return { success: false, error: `File too large. Maximum size is ${maxMB}MB.` };
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  if (!isValidImageBuffer(bytes)) {
    return {
      success: false,
      error: "Invalid file type. Only JPEG, PNG, WebP, AVIF, and HEIC/HEIF images are allowed.",
    };
  }

  return { success: true, file, bytes };
}

/**
 * Upload a recipe image (FormData input)
 * Requires recipeId to save to: uploads/recipes/{recipeId}/{hash}.jpg
 */
const uploadImage = authedProcedure.input(formDataInputSchema).mutation(async ({ ctx, input }) => {
  const recipeId = mediaId(input.get("recipeId"));

  log.debug({ userId: ctx.user.id, recipeId }, "Uploading recipe image");

  if (!recipeId) {
    return { success: false, error: "Recipe ID is required" };
  }

  const validation = await extractAndValidateImage(input);

  if (!validation.success) {
    return validation;
  }

  await assertRecipeMediaAccess(ctx, recipeId, "upload");

  try {
    const url = await saveImageBytes(validation.bytes, recipeId);

    log.info({ userId: ctx.user.id, recipeId, url }, "Recipe image uploaded");

    return { success: true, url };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to upload image";

    log.error({ userId: ctx.user.id, recipeId, error }, "Failed to upload recipe image");
    await releaseRecipeMediaClaim(ctx, recipeId);

    return { success: false, error: message };
  }
});

/**
 * Delete a recipe image by URL
 * URL format: /recipes/{recipeId}/{hash}.jpg
 */
const deleteImage = authedProcedure
  .input(z.object({ url: z.string() }))
  .mutation(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, url: input.url }, "Deleting recipe image");

    // Only recipe images (not avatars or other files), of a recipe the caller may edit.
    const recipeId = recipeIdOfMediaUrl(input.url);

    if (!recipeId) {
      return { success: false, error: "Invalid image URL format" };
    }

    await assertRecipeMediaAccess(ctx, recipeId, "delete");

    try {
      await deleteImageByUrl(input.url, recipeId);

      log.info({ userId: ctx.user.id, url: input.url }, "Recipe image deleted");

      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to delete image";

      log.error({ userId: ctx.user.id, error }, "Failed to delete recipe image");

      return { success: false, error: message };
    }
  });

/**
 * Upload a step image (FormData input with recipeId)
 * Images are stored in: uploads/recipes/{recipeId}/steps/{hash}.jpg
 */
const uploadStepImage = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }) => {
    const recipeId = mediaId(input.get("recipeId"));

    log.debug({ userId: ctx.user.id, recipeId }, "Uploading step image");

    if (!recipeId) {
      return { success: false, error: "Recipe ID is required" };
    }

    const validation = await extractAndValidateImage(input);

    if (!validation.success) {
      return validation;
    }

    await assertRecipeMediaAccess(ctx, recipeId, "upload");

    try {
      const url = await saveStepImageBytes(validation.bytes, recipeId);

      log.info({ userId: ctx.user.id, recipeId, url }, "Step image uploaded");

      return { success: true, url };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to upload step image";

      log.error({ userId: ctx.user.id, recipeId, error }, "Failed to upload step image");
      await releaseRecipeMediaClaim(ctx, recipeId);

      return { success: false, error: message };
    }
  });

const deleteStepImage = authedProcedure
  .input(z.object({ url: z.string() }))
  .mutation(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, url: input.url }, "Deleting step image");

    const recipeId = recipeIdOfMediaUrl(input.url);

    if (!recipeId) {
      return { success: false, error: "Invalid image URL format" };
    }

    await assertRecipeMediaAccess(ctx, recipeId, "delete");

    try {
      await deleteStepImageByUrl(input.url, recipeId);

      log.info({ userId: ctx.user.id, url: input.url }, "Step image deleted");

      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to delete step image";

      log.warn({ userId: ctx.user.id, error, url: input.url }, "Could not delete step image");

      return { success: false, error: message };
    }
  });

// --- Gallery Image Procedures ---

/**
 * Upload a gallery image (FormData input with recipeId)
 * Images are stored in: uploads/recipes/{recipeId}/{hash}.jpg
 * Also adds entry to recipe_images table
 */
const uploadGalleryImage = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }) => {
    const recipeId = mediaId(input.get("recipeId"));
    const orderStr = input.get("order") as string | null;

    log.debug({ userId: ctx.user.id, recipeId }, "Uploading gallery image");

    if (!recipeId) {
      return { success: false, error: "Recipe ID is required" };
    }

    // A create of this id still running links the file once it is stored.
    const validation = await extractAndValidateImage(input);

    if (!validation.success) {
      return validation;
    }

    await createSettled(recipeId);
    await assertRecipeMediaAccess(ctx, recipeId, "upload");

    // Check max images limit
    const currentCount = await countRecipeImages(recipeId);

    if (currentCount >= MAX_RECIPE_IMAGES) {
      return {
        success: false,
        error: `Maximum ${MAX_RECIPE_IMAGES} images allowed per recipe`,
      };
    }

    try {
      // Gallery images go to uploads/recipes/{recipeId}/{hash}.jpg
      const url = await saveImageBytes(validation.bytes, recipeId);

      // Parse order, default to current count (append to end)
      const order = orderStr ? parseInt(orderStr, 10) : currentCount;

      // Check if recipe exists in database before inserting into recipe_images
      // For new recipes (created via form), the recipe doesn't exist yet - images will be
      // linked when the recipe is saved via createRecipeWithRefs
      if ((await getRecipeHouseholdIds([recipeId])).has(recipeId)) {
        // Recipe exists, add to database
        const [imageRecord] = await addRecipeImages(recipeId, [{ image: url, order }]).catch(
          async (error: unknown) => {
            // A file with no row (the recipe erased meanwhile, say) would recreate a swept folder.
            await deleteUnreferencedRecipeFile(url, recipeId);
            throw error;
          }
        );

        if (!imageRecord) {
          return { success: false, error: "Failed to create image record" };
        }

        const versionedImageRecord = imageRecord as typeof imageRecord & { version: number };

        // A gallery upload on a stored recipe can change what the page leads
        // with; the Dish Colour follows the new hero (ADR-0023).
        await refreshDishColorForRecipe(recipeId);
        await afterCommit(ctx, "announcing the recipe", () => announceRecipeUpdated(ctx, recipeId));

        log.info(
          { userId: ctx.user.id, recipeId, url, imageId: imageRecord.id },
          "Gallery image uploaded"
        );

        return {
          success: true,
          url,
          id: imageRecord.id,
          order: imageRecord.order,
          version: versionedImageRecord.version,
        };
      } else {
        // Recipe doesn't exist yet (new recipe form), just return the URL
        // The image will be linked when the recipe is created
        log.info(
          { userId: ctx.user.id, recipeId, url },
          "Gallery image uploaded for pending recipe"
        );

        return { success: true, url, order };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to upload gallery image";

      log.error({ userId: ctx.user.id, recipeId, error }, "Failed to upload gallery image");
      await releaseRecipeMediaClaim(ctx, recipeId);

      return { success: false, error: message };
    }
  });

/**
 * Delete a gallery image by ID
 * Removes from database and filesystem
 */
const deleteGalleryImage = authedProcedure
  .input(DeleteRecipeImageInputSchema)
  .mutation(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, imageId: input.imageId }, "Deleting gallery image");

    const imageRecord = await getRecipeImageById(input.imageId);

    if (!imageRecord) {
      return { success: false, error: "Image not found" };
    }

    await assertRecipeAccess(ctx, imageRecord.recipeId, "edit");

    try {
      const result = await deleteRecipeImageById(input.imageId, input.version);

      if (result.stale) {
        log.info(
          { userId: ctx.user.id, imageId: input.imageId, version: input.version },
          "Ignoring stale gallery image delete"
        );

        return { success: true, stale: true };
      }

      // The row goes first: a stale delete removes nothing, the file included.
      try {
        await deleteImageByUrl(imageRecord.image, imageRecord.recipeId);
      } catch (fsError) {
        // Log but don't fail - file might already be deleted
        log.warn(
          { userId: ctx.user.id, imageId: input.imageId, error: fsError },
          "Could not delete gallery image file"
        );
      }

      // Deleting the hero image changes what the page leads with; the Dish
      // Colour follows what is left (ADR-0023).
      await refreshDishColorForRecipe(imageRecord.recipeId);
      await afterCommit(ctx, "announcing the recipe", () =>
        announceRecipeUpdated(ctx, imageRecord.recipeId)
      );

      log.info(
        { userId: ctx.user.id, imageId: input.imageId, url: imageRecord.image },
        "Gallery image deleted"
      );

      return { success: true, stale: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to delete gallery image";

      log.error(
        { userId: ctx.user.id, imageId: input.imageId, error },
        "Failed to delete gallery image"
      );

      return { success: false, error: message };
    }
  });

export const imagesProcedures = router({
  uploadImage,
  deleteImage,
  uploadStepImage,
  deleteStepImage,
  uploadGalleryImage,
  deleteGalleryImage,
});
