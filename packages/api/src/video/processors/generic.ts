import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import { judgeRecipe } from "@norish/api/parser/import-triage";
import { getVideoMetadata } from "@norish/api/video/yt-dlp";
import { videoLogger as log } from "@norish/shared-server/logger";

import type { VideoProcessorContext } from "../types";
import { BaseVideoProcessor, captionClearlyHoldsRecipe } from "../base-processor";

/** Videos from TikTok and every other site without its own processor. */
export class GenericVideoProcessor extends BaseVideoProcessor {
  readonly name = "GenericVideoProcessor";

  async process(context: VideoProcessorContext): Promise<FullRecipeInsertDTO> {
    const { url, tokens } = context;

    log.info({ url }, "Processing generic video");

    const probe = await getVideoMetadata(url, tokens);

    return this.importVideo(context, probe, async () => {
      const description = probe.metadata.description.trim();
      const verdict = await judgeRecipe(description);

      return {
        text: captionClearlyHoldsRecipe(description, verdict) ? description : undefined,
        // A silent video leaves nothing else to read, so any description but a clear "no" is tried.
        whenSilent: description !== "" && verdict !== "no",
        whenNoAudio: false,
      };
    });
  }
}
