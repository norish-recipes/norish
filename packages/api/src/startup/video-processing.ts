import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { videoLogger } from "@norish/shared-server/logger";

import { cleanupOldTempFiles } from "../video/cleanup";

export async function initializeVideoProcessing(): Promise<void> {
  // Spoken clips land in the same folder, video imports on or off.
  await cleanupOldTempFiles();

  if (!SERVER_CONFIG.VIDEO_PARSING_ENABLED) {
    return;
  }

  const { ensureYtDlpBinary } = await import("@norish/api/video/yt-dlp");

  await ensureYtDlpBinary();

  videoLogger.info("Video processing initialized");
}
