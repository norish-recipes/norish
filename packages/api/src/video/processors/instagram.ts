import { decode } from "html-entities";

import type { RecipeVerdict } from "@norish/api/parser/import-triage";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import type { SiteAuthTokenDecryptedDto } from "@norish/shared/contracts/dto/site-auth-tokens";
import { fetchRenderedPage } from "@norish/api/parser/fetch";
import { judgeRecipe } from "@norish/api/parser/import-triage";
import { extractRecipeWithAI } from "@norish/api/parser/recipe-extraction";
import { extractRecipeFromVideo } from "@norish/api/video/normalizer";
import { transcribe } from "@norish/shared-server/ai/runtime/runtime";
import { videoLogger as log } from "@norish/shared-server/logger";
import { downloadImage } from "@norish/shared-server/media/storage";
import { hasSteps } from "@norish/shared/lib/helpers";

import type { VideoMetadata, VideoProcessorContext } from "../types";
import { BaseVideoProcessor } from "../base-processor";
import { captionFailureAllowsTranscription, isMediaUnavailable } from "../errors";

/** The page's description meta tag, with either attribute order. */
const CAPTION_META_PATTERNS = [
  /<meta\s+(?:name|property)=["'](?:og:description|description)["']\s+content=["']([^"']+)["']/i,
  /<meta\s+content=["']([^"']+)["']\s+(?:name|property)=["'](?:og:description|description)["']/i,
];

/**
 * Extract caption/description from Instagram/Facebook page HTML.
 */
function extractCaptionFromHtml(html: string): string {
  for (const pattern of CAPTION_META_PATTERNS) {
    const content = html.match(pattern)?.[1];
    const decoded = content ? decode(content) : "";

    if (decoded.length > 50) return decoded;
  }

  return "";
}

/**
 * Whether a caption may hold a recipe worth extracting from, given import
 * triage's verdict on it (ADR-0035). Only a clear "no" refuses; anything
 * else triage said proceeds, and with no verdict the character count that
 * has always stood in for the question decides, against the floor the call
 * site names. An empty caption holds nothing either way.
 */
function captionMayHoldRecipe(
  caption: string,
  verdict: RecipeVerdict | null,
  minLength: number
): boolean {
  if (caption.length === 0) return false;

  return verdict === null ? caption.length >= minLength : verdict !== "no";
}

/**
 * Whether a caption clearly holds a recipe: the bar for paying a language
 * model extraction on it before the audio is transcribed. Only a clear
 * "yes" clears it by verdict; an unclear one leaves the length rule to
 * decide, as it did before there was a Decision Model, and a clear "no"
 * goes straight to the audio.
 */
function captionClearlyHoldsRecipe(
  caption: string,
  verdict: RecipeVerdict | null,
  minLength: number
): boolean {
  if (caption.length === 0) return false;
  if (verdict === "yes") return true;
  if (verdict === "no") return false;

  return caption.length >= minLength;
}

/**
 * Instagram video processor.
 * For images: OCR + description merged, sent to AI.
 * For videos: Try description first, fallback to transcription.
 */
export class InstagramProcessor extends BaseVideoProcessor {
  readonly name: string = "InstagramProcessor";

  async process(context: VideoProcessorContext): Promise<FullRecipeInsertDTO> {
    const { url, recipeId, tokens, householdCategories } = context;

    log.info({ url }, "Processing Instagram post");

    const metadata = await this.getMetadata(url, tokens, { photoPosts: true });

    if (metadata.videoStream === "absent") {
      return this.processImagePost(url, recipeId, metadata, tokens, householdCategories);
    }

    if (metadata.videoStream === "present") {
      return this.processVideoPost(url, recipeId, metadata, tokens, householdCategories);
    }

    // An Unclassified Post: yt-dlp said nothing either way, so the video path is
    // a guess worth making. It is only worth taking back if there turned out to
    // be no media here — a failing transcription or AI provider is a real
    // failure, and quietly answering it with a caption-only recipe would hide
    // the outage behind a thin recipe.
    try {
      return await this.processVideoPost(url, recipeId, metadata, tokens, householdCategories);
    } catch (err) {
      if (!isMediaUnavailable(err)) throw err;

      log.info({ url, err }, "Unclassified Instagram post had no media, trying caption");

      return this.processImagePost(url, recipeId, metadata, tokens, householdCategories);
    }
  }

  /**
   * Process an Instagram image post.
   * Uses AI vision for OCR + description extraction.
   */
  private async processImagePost(
    url: string,
    recipeId: string,
    metadata: VideoMetadata,
    tokens: SiteAuthTokenDecryptedDto[] | undefined,
    householdCategories: readonly string[]
  ): Promise<FullRecipeInsertDTO> {
    log.info({ url }, "Detected Instagram image post");

    let description = metadata.description?.trim() || "";
    let holdsRecipe = captionMayHoldRecipe(description, await judgeRecipe(description), 50);

    // If yt-dlp returned no usable caption, render the post and read its caption
    if (!holdsRecipe) {
      log.info({ url }, "Description holds no recipe, rendering the post");
      const html = await fetchRenderedPage(url, tokens);

      if (html) {
        description = extractCaptionFromHtml(html);
        log.info(
          { url, descriptionLength: description.length },
          "Extracted caption from the rendered page"
        );
        holdsRecipe = captionMayHoldRecipe(description, await judgeRecipe(description), 50);
      }
    }

    if (!holdsRecipe) {
      throw new Error("Instagram image posts are only supported if the caption contains a recipe");
    }

    // Use AI to extract recipe from description
    let recipe;

    try {
      recipe = await extractRecipeWithAI(description, recipeId, { url, householdCategories });
    } catch (error) {
      log.warn({ url, err: error }, "AI extraction failed for Instagram image post");
      throw new Error("Instagram image posts are only supported if the caption contains a recipe", {
        cause: error,
      });
    }

    // Download thumbnail as recipe image
    if (metadata.thumbnail) {
      try {
        const imagePath = await downloadImage(metadata.thumbnail, recipeId);

        recipe.images = [{ image: imagePath, order: 0 }];
      } catch {
        log.debug({ url }, "Failed to download Instagram thumbnail");
      }
    }

    log.info(
      { url, recipeName: recipe.name },
      "Successfully extracted recipe from Instagram image post"
    );

    return recipe;
  }

  /**
   * Process an Instagram video post.
   * Tries description first, falls back to audio transcription.
   */
  private async processVideoPost(
    url: string,
    recipeId: string,
    metadata: VideoMetadata,
    tokens: SiteAuthTokenDecryptedDto[] | undefined,
    householdCategories: readonly string[]
  ): Promise<FullRecipeInsertDTO> {
    let audioPath: string | null = null;
    let videoPath: string | null = null;

    try {
      log.info({ url }, "Processing Instagram video post");

      // The same probe as the first: a carousel's photo slide would fail a plain one.
      await this.validateLength(url, tokens, { photoPosts: true });

      // Download video file
      videoPath = await this.downloadAndConvertVideo(url, tokens);

      // Try extraction from description first, when the caption clearly
      // holds a recipe: a clear "yes" where there is a Decision Model, the
      // length otherwise. Cheaper than paying for a transcription that the
      // caption already answers. The one verdict serves both places the
      // caption is weighed, so it is asked once.
      const descriptionText = metadata.description?.trim() || "";
      const verdict = await judgeRecipe(descriptionText);
      let captionRecipe: FullRecipeInsertDTO | null = null;

      if (captionClearlyHoldsRecipe(descriptionText, verdict, 201)) {
        log.info(
          { url, contentLength: descriptionText.length },
          "Trying extraction from description first"
        );

        // A failed description extraction is not terminal: the audio itself
        // is still there to transcribe.
        try {
          const recipe = await extractRecipeFromVideo(
            descriptionText,
            metadata,
            recipeId,
            url,
            householdCategories
          );

          if (hasSteps(recipe)) {
            log.info({ url }, "Successfully extracted recipe from description");
            const savedVideo = videoPath
              ? await this.saveVideo(videoPath, recipeId, metadata.duration)
              : null;

            return this.addVideoToRecipe(recipe, savedVideo);
          }

          captionRecipe = recipe;
          log.info({ url }, "Description held no steps, transcribing for the method");
        } catch (descriptionExtractionError) {
          if (!captionFailureAllowsTranscription(descriptionExtractionError)) {
            throw descriptionExtractionError;
          }

          log.info(
            { url, err: descriptionExtractionError },
            "Description extraction failed, falling back to transcription"
          );
        }
      }

      // Fall back to audio transcription
      const recipe = await this.withTranscriptSteps(captionRecipe, async () => {
        try {
          audioPath = await this.downloadAudio(url, tokens);
        } catch (audioError) {
          // If audio download fails, try description-based extraction as last resort
          log.warn(
            { url, err: audioError },
            "Audio download failed, attempting description extraction"
          );

          if (!captionRecipe && captionMayHoldRecipe(descriptionText, verdict, 50)) {
            try {
              return await extractRecipeWithAI(descriptionText, recipeId, {
                url,
                householdCategories,
              });
            } catch (descriptionError) {
              log.warn({ url, err: descriptionError }, "Description extraction failed too");
            }
          }

          throw audioError;
        }

        log.info({ url }, "Starting audio transcription");
        const transcript = await transcribe(audioPath);

        log.info({ url, transcriptLength: transcript.length }, "Audio transcribed");

        // Combine transcript with description
        const combinedText = [transcript, descriptionText].filter(Boolean).join("\n\n---\n\n");

        return extractRecipeFromVideo(combinedText, metadata, recipeId, url, householdCategories);
      });

      const savedVideo = videoPath
        ? await this.saveVideo(videoPath, recipeId, metadata.duration)
        : null;

      return this.addVideoToRecipe(recipe, savedVideo);
    } finally {
      await this.cleanup(audioPath);
      if (videoPath?.includes("video-temp")) {
        await this.cleanup(videoPath);
      }
    }
  }
}
