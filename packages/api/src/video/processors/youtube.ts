import type { VideoProbe } from "@norish/api/video/yt-dlp";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import { cleanupFile } from "@norish/api/video/cleanup";
import { downloadCaptions, getVideoMetadata, parseVttFile } from "@norish/api/video/yt-dlp";
import { videoLogger as log } from "@norish/shared-server/logger";

import type { CaptionPlan } from "../base-processor";
import type { VideoProcessorContext } from "../types";
import { BaseVideoProcessor } from "../base-processor";

/**
 * YouTube video processor.
 * Prefers captions + description, falls back to audio transcription.
 */
export class YouTubeProcessor extends BaseVideoProcessor {
  readonly name = "YouTubeProcessor";
  /** Creators choose their own thumbnail here. */
  protected override readonly selectsThumbnail = false;

  async process(context: VideoProcessorContext): Promise<FullRecipeInsertDTO> {
    const { url, tokens } = context;

    log.info({ url }, "Processing YouTube video");

    const probe = await getVideoMetadata(url, tokens);

    return this.importVideo(context, probe, () => this.planFromCaptions(context, probe));
  }

  /** YouTube's own captions with the description, read first when there is enough of them. */
  private async planFromCaptions(
    { url, tokens }: VideoProcessorContext,
    { metadata, info }: VideoProbe
  ): Promise<CaptionPlan> {
    const description = metadata.description.trim();
    const filePath = await downloadCaptions(url, tokens, metadata.language, info);
    let captions = "";

    if (filePath) {
      try {
        captions = await parseVttFile(filePath);
        log.info({ url, captionLength: captions.length }, "Captions downloaded and parsed");
      } catch (err) {
        log.debug({ url, err }, "Could not read the captions, will use audio transcription");
      } finally {
        await cleanupFile(filePath);
      }
    }

    const text = [captions, description].filter(Boolean).join("\n\n---\n\n");

    return {
      text: text.length > 200 ? text : undefined,
      whenSilent: description !== "",
      whenNoAudio: false,
    };
  }
}
