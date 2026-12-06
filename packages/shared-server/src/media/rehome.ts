/**
 * A recipe's media moved from the folder one id gave it to another recipe's:
 * an import stores what it downloads under the id it was handed, and a
 * Recipe Archive overwrite or a reimport then writes over a recipe that
 * already has one. The files move and every media address follows them.
 */
import fs from "node:fs/promises";
import path from "node:path";

import type { FullRecipeInsertDTO } from "@norish/shared/contracts";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { serverLogger as log } from "@norish/shared-server/logger";

function rewriteRecipeMediaUrl(
  url: string | null | undefined,
  fromRecipeId: string,
  toRecipeId: string
) {
  if (!url || !url.startsWith(`/recipes/${fromRecipeId}/`)) {
    return url;
  }

  return `/recipes/${toRecipeId}${url.slice(`/recipes/${fromRecipeId}`.length)}`;
}

/**
 * The recipe with its media under `targetRecipeId`, moved from the folder of
 * `sourceRecipeId` (the payload's own id unless given). A move that fails is
 * logged and the addresses still follow, as an archive overwrite always did.
 */
export async function rehomeRecipeMedia(
  dto: FullRecipeInsertDTO,
  targetRecipeId: string,
  sourceRecipeId: string | undefined = dto.id
): Promise<FullRecipeInsertDTO> {
  if (!sourceRecipeId || sourceRecipeId === targetRecipeId) {
    return dto;
  }

  const sourceDir = path.join(SERVER_CONFIG.UPLOADS_DIR, "recipes", sourceRecipeId);
  const targetDir = path.join(SERVER_CONFIG.UPLOADS_DIR, "recipes", targetRecipeId);

  try {
    await fs.access(sourceDir);
    await fs.mkdir(targetDir, { recursive: true });
    await fs.cp(sourceDir, targetDir, { recursive: true, force: true });
    await fs.rm(sourceDir, { recursive: true, force: true });
  } catch (error) {
    log.warn(
      { err: error, sourceRecipeId, targetRecipeId },
      "Failed to move recipe media to the existing recipe's directory"
    );
  }

  return {
    ...dto,
    id: targetRecipeId,
    images: dto.images?.map((image) => ({
      ...image,
      image: rewriteRecipeMediaUrl(image.image, sourceRecipeId, targetRecipeId) ?? image.image,
    })),
    videos: dto.videos?.map((video) => ({
      ...video,
      video: rewriteRecipeMediaUrl(video.video, sourceRecipeId, targetRecipeId) ?? video.video,
      thumbnail:
        rewriteRecipeMediaUrl(video.thumbnail, sourceRecipeId, targetRecipeId) ?? video.thumbnail,
    })),
    steps: dto.steps?.map((step) => ({
      ...step,
      images: step.images?.map((image) => ({
        ...image,
        image: rewriteRecipeMediaUrl(image.image, sourceRecipeId, targetRecipeId) ?? image.image,
      })),
    })),
  };
}
