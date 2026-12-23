import { decode } from "html-entities";

import type { RecipeVerdict } from "@norish/api/parser/import-triage";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import type { SiteAuthTokenDecryptedDto } from "@norish/shared/contracts/dto/site-auth-tokens";
import { fetchRenderedPage } from "@norish/api/parser/fetch";
import { judgeRecipe } from "@norish/api/parser/import-triage";
import { extractRecipeWithAI } from "@norish/api/parser/recipe-extraction";
import { getVideoMetadata } from "@norish/api/video/yt-dlp";
import { videoLogger as log } from "@norish/shared-server/logger";
import { downloadImage } from "@norish/shared-server/media/storage";

import type { VideoMetadata, VideoProcessorContext } from "../types";
import { BaseVideoProcessor, captionClearlyHoldsRecipe } from "../base-processor";
import { isMediaUnavailable } from "../errors";

/** The page's description meta tag, with either attribute order. */
const CAPTION_META_PATTERNS = [
  /<meta\s+(?:name|property)=["'](?:og:description|description)["']\s+content=["']([^"']+)["']/i,
  /<meta\s+content=["']([^"']+)["']\s+(?:name|property)=["'](?:og:description|description)["']/i,
];

/** Whether a caption may hold a recipe: triage gave no clear "no", or enough text without it. */
function captionMayHoldRecipe(caption: string, verdict: RecipeVerdict | null): boolean {
  return verdict === null ? caption.length >= 50 : verdict !== "no";
}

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
 * Instagram video processor.
 * For images: OCR + description merged, sent to AI.
 * For videos: Try description first, fallback to transcription.
 */
export class InstagramProcessor extends BaseVideoProcessor {
  readonly name: string = "InstagramProcessor";

  async process(context: VideoProcessorContext): Promise<FullRecipeInsertDTO> {
    const { url, recipeId, tokens, householdCategories } = context;

    log.info({ url }, "Processing Instagram post");

    const probe = await getVideoMetadata(url, tokens, { photoPosts: true });
    const { metadata } = probe;
    const importVideo = () =>
      this.importVideo(context, probe, async () => {
        const description = metadata.description.trim();
        const verdict = await judgeRecipe(description);
        const mayHoldRecipe = captionMayHoldRecipe(description, verdict);

        return {
          text: captionClearlyHoldsRecipe(description, verdict) ? description : undefined,
          whenSilent: mayHoldRecipe,
          whenNoAudio: mayHoldRecipe,
        };
      });

    if (metadata.videoStream === "absent") {
      return this.processImagePost(url, recipeId, metadata, tokens, householdCategories);
    }

    if (metadata.videoStream === "present") return importVideo();

    // An Unclassified Post: yt-dlp said nothing either way, so the video path is
    // a guess worth making. It is only worth taking back if there turned out to
    // be no media here — a failing transcription or AI provider is a real
    // failure, and quietly answering it with a caption-only recipe would hide
    // the outage behind a thin recipe.
    try {
      return await importVideo();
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

    let description = metadata.description.trim();
    let holdsRecipe = captionMayHoldRecipe(description, await judgeRecipe(description));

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
        holdsRecipe = captionMayHoldRecipe(description, await judgeRecipe(description));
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
}
