import path from "path";

import {
  addRecipeVideos,
  countRecipeVideos,
  deleteRecipeVideoById,
  getRecipeHouseholdIds,
  getRecipeVideoById,
} from "@norish/db/repositories/recipes";
import { getMaxVideoFileSize } from "@norish/shared-server/config/server-config-loader";
import { trpcLogger as log } from "@norish/shared-server/logger";
import {
  deleteUnreferencedRecipeFile,
  deleteVideoByUrl,
  saveVideoBytes,
} from "@norish/shared-server/media/storage";
import { ALLOWED_VIDEO_MIME_SET } from "@norish/shared/contracts";
import { DeleteRecipeVideoInputSchema, MAX_RECIPE_VIDEOS } from "@norish/shared/contracts/zod";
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
  releaseRecipeMediaClaim,
} from "./helpers";

// --- Shared Helpers ---

type VideoValidationResult =
  | { success: true; file: UploadedFile; bytes: Buffer; ext: string }
  | { success: false; error: string };

/**
 * Extract and validate video file from FormData.
 */
async function extractAndValidateVideo(formData: FormDataInput): Promise<VideoValidationResult> {
  const file = getUploadedFile(formData, "video");

  if (!file) {
    return { success: false, error: "No video file provided" };
  }

  if (!ALLOWED_VIDEO_MIME_SET.has(file.type)) {
    return {
      success: false,
      error: "Invalid file type. Only MP4, WebM, and MOV videos are allowed.",
    };
  }

  const maxVideoFileSize = await getMaxVideoFileSize();

  if (file.size > maxVideoFileSize) {
    const maxMB = Math.round(maxVideoFileSize / 1024 / 1024);

    return { success: false, error: `Video too large. Maximum size is ${maxMB}MB.` };
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  // Get extension from filename. saveVideoBytes re-derives the extension from
  // the magic bytes and refuses the file when neither identifies an allowed
  // format, so there is no default here: an empty extension must not silently
  // become ".mp4".
  const ext = path.extname(file.name).toLowerCase();

  return { success: true, file, bytes, ext };
}

/**
 * Upload a gallery video (FormData input with recipeId)
 * Videos are stored in: uploads/recipes/{recipeId}/video-{timestamp}.{ext}
 * Also adds entry to recipe_videos table
 */
const uploadGalleryVideo = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }) => {
    const recipeId = mediaId(input.get("recipeId"));
    const orderStr = input.get("order") as string | null;
    const durationStr = input.get("duration") as string | null;

    log.debug({ userId: ctx.user.id, recipeId }, "Uploading gallery video");

    if (!recipeId) {
      return { success: false, error: "Recipe ID is required" };
    }

    // A create of this id still running links the file once it is stored.
    const validation = await extractAndValidateVideo(input);

    if (!validation.success) {
      return validation;
    }

    await createSettled(recipeId);
    await assertRecipeMediaAccess(ctx, recipeId, "upload");

    // Check max videos limit
    const currentCount = await countRecipeVideos(recipeId);

    if (currentCount >= MAX_RECIPE_VIDEOS) {
      return {
        success: false,
        error: `Maximum ${MAX_RECIPE_VIDEOS} videos allowed per recipe`,
      };
    }

    try {
      // Parse duration if provided by client
      const duration = durationStr ? parseFloat(durationStr) : undefined;

      // Save video file
      const savedVideo = await saveVideoBytes(validation.bytes, recipeId, validation.ext, duration);

      // Parse order, default to current count (append to end)
      const order = orderStr ? parseInt(orderStr, 10) : currentCount;

      // Check if recipe exists in database before inserting into recipe_videos
      if ((await getRecipeHouseholdIds([recipeId])).has(recipeId)) {
        // Recipe exists, add to database
        const [videoRecord] = await addRecipeVideos(recipeId, [
          {
            video: savedVideo.video,
            thumbnail: null, // No thumbnail generation for now
            duration: savedVideo.duration,
            order,
          },
        ]).catch(async (error: unknown) => {
          // A file with no row (the recipe erased meanwhile, say) would recreate a swept folder.
          await deleteUnreferencedRecipeFile(savedVideo.video, recipeId);
          throw error;
        });

        if (!videoRecord) {
          return { success: false, error: "Failed to create video record" };
        }

        const versionedVideoRecord = videoRecord as typeof videoRecord & { version: number };

        await afterCommit(ctx, "announcing the recipe", () => announceRecipeUpdated(ctx, recipeId));

        log.info(
          { userId: ctx.user.id, recipeId, url: savedVideo.video, videoId: videoRecord.id },
          "Gallery video uploaded"
        );

        return {
          success: true,
          url: savedVideo.video,
          id: videoRecord.id,
          duration: videoRecord.duration,
          thumbnail: videoRecord.thumbnail,
          order: videoRecord.order,
          version: versionedVideoRecord.version,
        };
      } else {
        // Recipe doesn't exist yet (new recipe form), just return the URL
        log.info(
          { userId: ctx.user.id, recipeId, url: savedVideo.video },
          "Gallery video uploaded for pending recipe"
        );

        return {
          success: true,
          url: savedVideo.video,
          duration: savedVideo.duration,
          thumbnail: null,
          order,
        };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to upload gallery video";

      log.error({ userId: ctx.user.id, recipeId, error }, "Failed to upload gallery video");
      await releaseRecipeMediaClaim(ctx, recipeId);

      return { success: false, error: message };
    }
  });

/**
 * Delete a gallery video by ID
 * Removes from database and filesystem
 */
const deleteGalleryVideo = authedProcedure
  .input(DeleteRecipeVideoInputSchema)
  .mutation(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id, videoId: input.videoId }, "Deleting gallery video");

    const videoRecord = await getRecipeVideoById(input.videoId);

    if (!videoRecord) {
      return { success: false, error: "Video not found" };
    }

    await assertRecipeAccess(ctx, videoRecord.recipeId, "edit");

    try {
      const result = await deleteRecipeVideoById(input.videoId, input.version);

      if (result.stale) {
        log.info(
          { userId: ctx.user.id, videoId: input.videoId, version: input.version },
          "Ignoring stale gallery video delete"
        );

        return { success: true, stale: true };
      }

      // The row goes first: a stale delete removes nothing, the file included.
      try {
        await deleteVideoByUrl(videoRecord.video, videoRecord.recipeId);
      } catch (fsError) {
        // Log but don't fail - file might already be deleted
        log.warn(
          { userId: ctx.user.id, videoId: input.videoId, error: fsError },
          "Could not delete gallery video file"
        );
      }

      await afterCommit(ctx, "announcing the recipe", () =>
        announceRecipeUpdated(ctx, videoRecord.recipeId)
      );

      log.info(
        { userId: ctx.user.id, videoId: input.videoId, url: videoRecord.video },
        "Gallery video deleted"
      );

      return { success: true, stale: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to delete gallery video";

      log.error(
        { userId: ctx.user.id, videoId: input.videoId, error },
        "Failed to delete gallery video"
      );

      return { success: false, error: message };
    }
  });

export const videosProcedures = router({
  uploadGalleryVideo,
  deleteGalleryVideo,
});
