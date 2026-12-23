import type { RecipeVerdict } from "@norish/api/parser/import-triage";
import type { VideoProbe, YtDlpInfo } from "@norish/api/video/yt-dlp";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import type { SiteAuthTokenDecryptedDto } from "@norish/shared/contracts/dto/site-auth-tokens";
import { extractRecipeWithAI } from "@norish/api/parser/recipe-extraction";
import { cleanupFile } from "@norish/api/video/cleanup";
import { extractRecipeFromVideo } from "@norish/api/video/normalizer";
import {
  downloadVideo,
  downloadVideoAudio,
  extractAudio,
  getFfmpegPath,
  validateVideoLength,
} from "@norish/api/video/yt-dlp";
import { EmptyTranscriptError } from "@norish/shared-server/ai/runtime/errors";
import { transcribe } from "@norish/shared-server/ai/runtime/runtime";
import { videoLogger as log } from "@norish/shared-server/logger";
import {
  convertToMp4,
  fetchImage,
  saveImageBytes,
  saveVideoFile,
} from "@norish/shared-server/media/storage";
import { hasSteps } from "@norish/shared/lib/helpers";

import type { VideoMetadata, VideoProcessor, VideoProcessorContext } from "./types";
import { captionFailureAllowsTranscription } from "./errors";
import { selectThumbnail } from "./thumbnail-selector";

/** A downloaded video in the temp folder, with what ffmpeg read from it. */
type VideoFile = Pick<
  Awaited<ReturnType<typeof convertToMp4>>,
  "filePath" | "duration" | "hasAudio"
>;

/** How a video's caption may stand in for its speech. */
export interface CaptionPlan {
  /** Read before the audio, because it clearly holds a recipe. */
  text?: string;
  /** Whether the description is read alone when the video has no speech. */
  whenSilent: boolean;
  /** Whether the description is read alone when the audio can't be downloaded. */
  whenNoAudio: boolean;
}

/**
 * Whether a caption clearly holds a recipe, so it is worth an extraction before the audio is
 * transcribed: a clear "yes" from import triage (ADR-0035), or enough text when it is unsure.
 */
export function captionClearlyHoldsRecipe(caption: string, verdict: RecipeVerdict | null): boolean {
  return verdict === "yes" || (verdict !== "no" && caption.length > 200);
}

/**
 * What every platform's video import shares: the video downloads while its caption is read, and
 * the audio is transcribed when the caption is not enough.
 */
export abstract class BaseVideoProcessor implements VideoProcessor {
  abstract readonly name: string;
  /** Whether AI may pick a frame over the platform's thumbnail. */
  protected readonly selectsThumbnail: boolean = true;

  abstract process(context: VideoProcessorContext): Promise<FullRecipeInsertDTO>;

  /** Imports a probed video; `planCaption` runs beside the download. */
  protected async importVideo(
    context: VideoProcessorContext,
    { metadata, info }: VideoProbe,
    planCaption: () => Promise<CaptionPlan>
  ): Promise<FullRecipeInsertDTO> {
    const { url, recipeId, tokens } = context;

    await validateVideoLength(metadata.duration);

    // Never rejects, so work that needs the file can await it beside the extraction.
    const downloading = this.downloadAndConvertVideo(url, tokens, info);
    let audio: Promise<string | null> | undefined;
    const loadAudio = () => (audio ??= this.loadAudio(url, tokens, info, downloading));
    let thumbnail: Promise<Buffer | null> | undefined;
    const loadThumbnail = () => (thumbnail ??= this.loadThumbnail(metadata.thumbnail));
    const ended = new AbortController();
    let markRecipeRead = () => {};
    const recipeRead = new Promise<void>((resolve) => (markRecipeRead = resolve));
    // Never rejects; null keeps the platform's thumbnail.
    const selecting = this.selectsThumbnail
      ? selectThumbnail(downloading, metadata, loadThumbnail, recipeRead, ended.signal)
      : null;

    try {
      // An Unclassified Post may hold no media: that has to show before an extraction is paid for.
      if (metadata.videoStream === "unknown" && !(await downloading)) await loadAudio();

      const recipe = await this.readRecipe(context, metadata, await planCaption(), loadAudio);

      markRecipeRead();
      const file = await downloading;
      const saved = file && (await this.saveVideo(file, recipeId, metadata.duration));

      if (saved) {
        recipe.videos = [{ video: saved.video, duration: saved.duration ?? 0, order: 0 }];
      }

      const picture = (await selecting) ?? (await loadThumbnail());
      const image = picture && (await this.saveImage(picture, recipeId));

      if (image) recipe.images = [{ image, order: 0 }];

      return recipe;
    } finally {
      ended.abort();
      await selecting;
      const paths = [(await downloading)?.filePath, await audio?.catch(() => null)];

      await Promise.all(paths.map((path) => path && cleanupFile(path)));
    }
  }

  /**
   * The recipe from the caption when it has steps, else from the speech with the description. A
   * caption recipe without steps is kept when the speech brings none or fails.
   */
  private async readRecipe(
    { url, recipeId, householdCategories }: VideoProcessorContext,
    metadata: VideoMetadata,
    caption: CaptionPlan,
    loadAudio: () => Promise<string | null>
  ): Promise<FullRecipeInsertDTO> {
    const description = metadata.description.trim();
    const extract = (text: string) =>
      extractRecipeFromVideo(text, metadata, recipeId, url, householdCategories);
    // False when the caption step reads that same text, so it is not read again after failing.
    const descriptionUnread = caption.text !== description;
    let captionRecipe: FullRecipeInsertDTO | null = null;

    if (caption.text) {
      log.info({ url, contentLength: caption.text.length }, "Trying extraction from the caption");

      try {
        const recipe = await extract(caption.text);

        if (hasSteps(recipe)) return recipe;

        captionRecipe = recipe;
        log.info({ url }, "The caption held no steps, transcribing for the method");
      } catch (err) {
        if (!captionFailureAllowsTranscription(err)) throw err;

        log.info({ url, err }, "Caption extraction failed, falling back to transcription");
      }
    }

    try {
      let audioPath: string | null;

      try {
        audioPath = await loadAudio();
      } catch (audioError) {
        if (captionRecipe || !caption.whenNoAudio || !descriptionUnread) throw audioError;

        log.warn({ url, err: audioError }, "Audio download failed, reading the description");

        return await extractRecipeWithAI(description, recipeId, { url, householdCategories }).catch(
          (err: unknown) => {
            log.warn({ url, err }, "Description extraction failed too");

            throw audioError;
          }
        );
      }

      const transcript = await this.transcribeSpeech(
        audioPath,
        !captionRecipe && caption.whenSilent && descriptionUnread
      );
      const recipe = await extract([transcript, description].filter(Boolean).join("\n\n---\n\n"));

      return captionRecipe && !hasSteps(recipe) ? captionRecipe : recipe;
    } catch (err) {
      if (!captionRecipe) throw err;

      log.warn({ url, err }, "Transcription failed, keeping the caption recipe without steps");

      return captionRecipe;
    }
  }

  /**
   * The transcript, or "" for a video without speech whose description may be read instead. A
   * failing provider still fails the import (#513).
   */
  private async transcribeSpeech(
    audioPath: string | null,
    mayReadDescription: boolean
  ): Promise<string> {
    try {
      if (!audioPath) throw new EmptyTranscriptError();

      return await transcribe(audioPath);
    } catch (err) {
      if (!(err instanceof EmptyTranscriptError) || !mayReadDescription) throw err;

      log.info("Video has no speech, extracting from the description alone");

      return "";
    }
  }

  /** The video's audio from its downloaded file, else from yt-dlp; null when it has no sound. */
  private async loadAudio(
    url: string,
    tokens: SiteAuthTokenDecryptedDto[] | undefined,
    info: YtDlpInfo,
    downloading: Promise<VideoFile | null>
  ): Promise<string | null> {
    const file = await downloading;

    if (file?.hasAudio === false) {
      // The same rule as yt-dlp's `bestaudio`: a site can keep the sound in a file of its own.
      const separateAudio = info.formats?.some((f) => f.vcodec === "none" && f.acodec !== "none");

      if (!separateAudio) return null;
    } else if (file) {
      try {
        return await extractAudio(file.filePath);
      } catch (err) {
        log.warn({ url, err }, "Could not take the audio from the video, downloading it");
      }
    }

    return downloadVideoAudio(url, tokens, info);
  }

  /** The video as MP4 where possible, or null when it could not be had. */
  private async downloadAndConvertVideo(
    url: string,
    tokens: SiteAuthTokenDecryptedDto[] | undefined,
    info: YtDlpInfo
  ): Promise<VideoFile | null> {
    try {
      log.info({ url }, "Downloading video file");
      const { filePath } = await downloadVideo(url, tokens, info);
      const result = await convertToMp4(filePath, getFfmpegPath());

      log.info({ method: result.method, converted: result.converted }, "Video conversion complete");

      return result;
    } catch (err) {
      log.warn({ err }, "Failed to download/convert video file");

      return null;
    }
  }

  /** The platform's thumbnail, or null when there is none or it can't be downloaded. */
  private async loadThumbnail(url: string): Promise<Buffer | null> {
    if (!url) return null;

    try {
      return await fetchImage(url);
    } catch (err) {
      log.debug({ err }, "Failed to download video thumbnail");

      return null;
    }
  }

  /** Saves the recipe's image, or returns null so the import goes on without one. */
  private async saveImage(bytes: Buffer, recipeId: string): Promise<string | null> {
    try {
      return await saveImageBytes(bytes, recipeId);
    } catch (err) {
      log.warn({ err }, "Failed to save the video's image");

      return null;
    }
  }

  /** Saves the video in the recipe's folder, with its measured length when the site gave none. */
  private async saveVideo(file: VideoFile, recipeId: string, duration: number) {
    try {
      return await saveVideoFile(file.filePath, recipeId, duration || file.duration || undefined);
    } catch (err) {
      log.warn({ err }, "Failed to save video file");

      return null;
    }
  }
}
