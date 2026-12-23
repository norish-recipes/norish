// @vitest-environment node
/**
 * What the Instagram processor decides, asked at its entry point.
 *
 * #513: classification asked yt-dlp for a duration and read its absence as "no
 * video", so on some yt-dlp versions every reel took the caption-only path -
 * losing the video and the creator, and failing outright on reels whose caption
 * is not a whole recipe.
 *
 * The fix names the third answer. A post yt-dlp said nothing about is an
 * Unclassified Post, it takes the video path, and it falls back to the caption
 * only when the media itself could not be had. A transcription or AI failure
 * must surface as the failure it is: degrading to a caption-only recipe would
 * hand the user a thin recipe with no signal that their provider is down -
 * the same silent-degradation shape as the bug being fixed.
 *
 * This is the only seam that can express that narrowing, because the pure
 * helpers underneath it do not throw.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VideoMetadata } from "@norish/api/video/types";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import { MediaUnavailableError } from "@norish/api/video/errors";
import { InstagramProcessor } from "@norish/api/video/processors/instagram";
import {
  AIProviderError,
  AIResponseError,
  EmptyTranscriptError,
} from "@norish/shared-server/ai/runtime/errors";

/** Every boundary the processor reaches through, and nothing else. */
const boundary = vi.hoisted(() => ({
  getVideoMetadata: vi.fn(),
  validateVideoLength: vi.fn(),
  downloadVideo: vi.fn(),
  downloadVideoAudio: vi.fn(),
  extractAudio: vi.fn(),
  convertToMp4: vi.fn(),
  saveVideoFile: vi.fn(),
  downloadImage: vi.fn(),
  transcribe: vi.fn(),
  extractRecipeFromVideo: vi.fn(),
  extractRecipeWithAI: vi.fn(),
  fetchRenderedPage: vi.fn(),
  judgeRecipe: vi.fn(),
}));

vi.mock("@norish/api/video/yt-dlp", () => ({
  getVideoMetadata: boundary.getVideoMetadata,
  validateVideoLength: boundary.validateVideoLength,
  downloadVideo: boundary.downloadVideo,
  downloadVideoAudio: boundary.downloadVideoAudio,
  extractAudio: boundary.extractAudio,
  getFfmpegPath: () => null,
}));

vi.mock("@norish/shared-server/media/storage", () => ({
  convertToMp4: boundary.convertToMp4,
  saveVideoFile: boundary.saveVideoFile,
  downloadImage: boundary.downloadImage,
}));

vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({
  transcribe: boundary.transcribe,
}));
vi.mock("@norish/api/video/normalizer", () => ({
  extractRecipeFromVideo: boundary.extractRecipeFromVideo,
}));
vi.mock("@norish/api/parser/recipe-extraction", () => ({
  extractRecipeWithAI: boundary.extractRecipeWithAI,
}));
vi.mock("@norish/api/parser/fetch", () => ({ fetchRenderedPage: boundary.fetchRenderedPage }));
vi.mock("@norish/api/parser/import-triage", () => ({ judgeRecipe: boundary.judgeRecipe }));
vi.mock("@norish/api/video/cleanup", () => ({ cleanupFile: vi.fn() }));
vi.mock("@norish/shared-server/logger", () => ({
  videoLogger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const URL_UNDER_TEST = "https://www.instagram.com/reel/ABC123/";
const RECIPE_ID = "recipe-1";
const HOUSEHOLD = ["Breakfast", "Lunch", "Dinner", "Snack", "Drinks"];

/** A caption long enough to clear the image-post floor but not the video one. */
const SHORT_CAPTION = "A quick pasta with garlic, chilli and a lot of good olive oil.";

/** A caption the video path will try before reaching for the audio. */
const LONG_CAPTION = `${SHORT_CAPTION} `.repeat(6);

/** What the probe answers: the metadata, and the raw info beside it. */
function metadata(over: Partial<VideoMetadata>): { metadata: VideoMetadata; info: object } {
  return {
    metadata: {
      title: "Pasta reel",
      description: "",
      duration: 0,
      thumbnail: "",
      videoStream: "unknown",
      ...over,
    },
    info: {},
  };
}

/** A fresh recipe per call - the processor writes images onto what it gets. */
function recipe(): FullRecipeInsertDTO {
  return {
    name: "Pasta",
    steps: [{ step: "Boil the pasta.", systemUsed: "metric", order: 0 }],
  } as FullRecipeInsertDTO;
}

/** What a caption that lists only the ingredients extracts to. */
function steplessRecipe(): FullRecipeInsertDTO {
  return { name: "Caption pasta", steps: [] } as FullRecipeInsertDTO;
}

function process() {
  return new InstagramProcessor().process({
    url: URL_UNDER_TEST,
    recipeId: RECIPE_ID,
    householdCategories: HOUSEHOLD,
  });
}

/** The media downloads and converts cleanly. */
function mediaIsAvailable() {
  boundary.validateVideoLength.mockResolvedValue(undefined);
  boundary.downloadVideo.mockResolvedValue({ filePath: "/tmp/v.mp4", extension: ".mp4" });
  boundary.convertToMp4.mockResolvedValue({
    filePath: "/tmp/v.mp4",
    converted: false,
    method: "none",
    duration: 47,
    hasAudio: true,
  });
  // ffmpeg cannot take the audio here, so yt-dlp downloads it; extractions.test.ts has the usual way.
  boundary.extractAudio.mockRejectedValue(new Error("ffmpeg failed"));
  boundary.saveVideoFile.mockResolvedValue({ video: "recipes/recipe-1/v.mp4", duration: 47 });
}

beforeEach(() => {
  mediaIsAvailable();
  boundary.downloadImage.mockResolvedValue("recipes/recipe-1/thumb.jpg");
  // No Decision Model: import triage has no opinion and the length rules stand.
  boundary.judgeRecipe.mockResolvedValue(null);
});

describe("a post yt-dlp reports a video stream for", () => {
  it("takes the video path and keeps the video", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    const result = await process();

    expect(result.videos).toEqual([{ video: "recipes/recipe-1/v.mp4", duration: 47, order: 0 }]);
    expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
  });

  it("takes it even when yt-dlp reported no duration", async () => {
    // The exact reported case: a reel with a video stream and no duration.
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 0, description: LONG_CAPTION })
    );
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await process();

    expect(boundary.downloadVideo).toHaveBeenCalled();
  });
});

describe("a post yt-dlp reports no video stream for", () => {
  it("imports from its caption without touching the video path", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "absent", description: SHORT_CAPTION })
    );
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    const result = await process();

    expect(result.name).toBe("Pasta");
    expect(boundary.validateVideoLength).not.toHaveBeenCalled();
    expect(boundary.downloadVideo).not.toHaveBeenCalled();
  });

  it("asks yt-dlp to answer for a post with no video formats (#762)", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "absent", description: SHORT_CAPTION })
    );
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    await process();

    expect(boundary.getVideoMetadata).toHaveBeenCalledWith(expect.any(String), undefined, {
      photoPosts: true,
    });
  });

  it("checks the length that probe gave, without another one", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await process();

    expect(boundary.validateVideoLength).toHaveBeenCalledWith(47);
    expect(boundary.getVideoMetadata).toHaveBeenCalledTimes(1);
  });
});

describe("an Unclassified Post", () => {
  it("attempts the video path", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "unknown", description: LONG_CAPTION })
    );
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    const result = await process();

    expect(result.videos).toEqual([{ video: "recipes/recipe-1/v.mp4", duration: 47, order: 0 }]);
    expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
  });

  it("falls back to the caption when there was no media to download", async () => {
    boundary.getVideoMetadata.mockResolvedValue(metadata({ videoStream: "unknown" }));
    boundary.downloadVideo.mockRejectedValue(new MediaUnavailableError("Video unavailable"));
    boundary.downloadVideoAudio.mockRejectedValue(new MediaUnavailableError("Video unavailable"));
    boundary.fetchRenderedPage.mockResolvedValue(
      `<meta property="og:description" content="${SHORT_CAPTION}" />`
    );
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    const result = await process();

    expect(result.name).toBe("Pasta");
    expect(boundary.transcribe).not.toHaveBeenCalled();
  });

  it("falls back to the caption when the video was too long to accept", async () => {
    boundary.getVideoMetadata.mockResolvedValue(metadata({ videoStream: "unknown" }));
    boundary.validateVideoLength.mockRejectedValue(
      new MediaUnavailableError("Video exceeds maximum length of 2:00 (actual: 9:13)")
    );
    boundary.fetchRenderedPage.mockResolvedValue(
      `<meta property="og:description" content="${SHORT_CAPTION}" />`
    );
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    await expect(process()).resolves.toMatchObject({ name: "Pasta" });
  });

  it("finds the media missing before it pays for a caption extraction", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "unknown", description: LONG_CAPTION })
    );
    boundary.downloadVideo.mockRejectedValue(new MediaUnavailableError("Video unavailable"));
    boundary.downloadVideoAudio.mockRejectedValue(new MediaUnavailableError("Video unavailable"));
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    await expect(process()).resolves.toMatchObject({ name: "Pasta" });
    expect(boundary.extractRecipeFromVideo).not.toHaveBeenCalled();
    expect(boundary.extractRecipeWithAI).toHaveBeenCalledTimes(1);
  });

  it("fails the import when transcription fails", async () => {
    boundary.getVideoMetadata.mockResolvedValue(metadata({ videoStream: "unknown" }));
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockRejectedValue(new Error("Transcription provider unreachable"));

    await expect(process()).rejects.toThrow("Transcription provider unreachable");
    expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
  });

  it("fails the import when the AI provider fails", async () => {
    boundary.getVideoMetadata.mockResolvedValue(metadata({ videoStream: "unknown" }));
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockResolvedValue("first, boil the water");
    boundary.extractRecipeFromVideo.mockRejectedValue(new Error("AI provider returned an error"));

    await expect(process()).rejects.toThrow("AI provider returned an error");
    expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
  });
});

describe("a caption extraction that fails (#645)", () => {
  beforeEach(() => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockResolvedValue("first, boil the water");
  });

  it("fails the import without transcribing when the AI provider refused", async () => {
    const rateLimited = new AIProviderError("The AI provider rate-limited the request.", {
      retryable: true,
    });

    boundary.extractRecipeFromVideo.mockRejectedValue(rateLimited);

    await expect(process()).rejects.toBe(rateLimited);
    expect(boundary.transcribe).not.toHaveBeenCalled();
  });

  it("falls back to transcription when the caption held no usable recipe", async () => {
    boundary.extractRecipeFromVideo
      .mockRejectedValueOnce(new AIResponseError("missing required fields"))
      .mockResolvedValueOnce(recipe());

    await expect(process()).resolves.toMatchObject({ name: "Pasta" });
    expect(boundary.transcribe).toHaveBeenCalledWith("/tmp/a.mp3");
  });
});

describe("a caption recipe without steps", () => {
  beforeEach(() => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockResolvedValue("first, boil the water");
  });

  it("transcribes the video for its method", async () => {
    boundary.extractRecipeFromVideo
      .mockResolvedValueOnce(steplessRecipe())
      .mockResolvedValueOnce(recipe());

    await expect(process()).resolves.toMatchObject({
      name: "Pasta",
      videos: [{ video: "recipes/recipe-1/v.mp4", duration: 47, order: 0 }],
    });
    expect(boundary.transcribe).toHaveBeenCalledWith("/tmp/a.mp3");
  });

  it("keeps the caption recipe when the transcript has no steps either", async () => {
    boundary.extractRecipeFromVideo
      .mockResolvedValueOnce(steplessRecipe())
      .mockResolvedValueOnce({ name: "Spoken pasta", steps: [] } as FullRecipeInsertDTO);

    await expect(process()).resolves.toMatchObject({ name: "Caption pasta" });
  });

  it("keeps the caption recipe when transcription fails", async () => {
    boundary.extractRecipeFromVideo.mockResolvedValueOnce(steplessRecipe());
    boundary.transcribe.mockRejectedValue(new Error("Transcription provider unreachable"));

    await expect(process()).resolves.toMatchObject({
      name: "Caption pasta",
      videos: [{ video: "recipes/recipe-1/v.mp4", duration: 47, order: 0 }],
    });
  });
});

describe("a video without speech", () => {
  beforeEach(() => {
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockRejectedValue(new EmptyTranscriptError());
  });

  it("is read from its short caption when that may hold a recipe", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", description: SHORT_CAPTION })
    );
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await expect(process()).resolves.toMatchObject({ name: "Pasta" });
    expect(boundary.extractRecipeFromVideo.mock.calls.map(([text]) => text)).toEqual([
      SHORT_CAPTION,
    ]);
  });

  it.each([
    ["too short to hold one", "Yum!", null],
    ["no recipe by the Decision Model's word", SHORT_CAPTION, "no"],
  ])("fails the import when the caption is %s", async (_, description, verdict) => {
    boundary.getVideoMetadata.mockResolvedValue(metadata({ videoStream: "present", description }));
    boundary.judgeRecipe.mockResolvedValue(verdict);

    await expect(process()).rejects.toBeInstanceOf(EmptyTranscriptError);
    expect(boundary.extractRecipeFromVideo).not.toHaveBeenCalled();
  });

  it("keeps a caption recipe without steps, without a second extraction", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", description: LONG_CAPTION })
    );
    boundary.extractRecipeFromVideo.mockResolvedValue(steplessRecipe());

    await expect(process()).resolves.toMatchObject({ name: "Caption pasta" });
    expect(boundary.extractRecipeFromVideo).toHaveBeenCalledTimes(1);
  });
});

describe("import triage with a Decision Model", () => {
  it("refuses a photo post whose caption the Decision Model is sure holds no recipe, with the existing message", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "absent", description: LONG_CAPTION })
    );
    boundary.fetchRenderedPage.mockResolvedValue("");
    boundary.judgeRecipe.mockResolvedValue("no");

    await expect(process()).rejects.toThrow(
      "Instagram image posts are only supported if the caption contains a recipe"
    );
    expect(boundary.judgeRecipe).toHaveBeenCalledWith(LONG_CAPTION.trim());
    expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
  });

  it("imports a photo post from a short caption the Decision Model says holds a recipe", async () => {
    const terse = "Toast. Butter. Jam.";

    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "absent", description: terse })
    );
    boundary.judgeRecipe.mockResolvedValue("yes");
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    const result = await process();

    expect(result.name).toBe("Pasta");
    // Long enough by the Decision's word: the post is not rendered for more.
    expect(boundary.fetchRenderedPage).not.toHaveBeenCalled();
    expect(boundary.extractRecipeWithAI).toHaveBeenCalledWith(terse, RECIPE_ID, {
      url: URL_UNDER_TEST,
      householdCategories: HOUSEHOLD,
    });
  });

  it("extracts a video post from a short caption the Decision Model says holds a recipe, before any transcription", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: SHORT_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue("yes");
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    const result = await process();

    expect(result.videos).toEqual([{ video: "recipes/recipe-1/v.mp4", duration: 47, order: 0 }]);
    expect(boundary.extractRecipeFromVideo).toHaveBeenCalledWith(
      SHORT_CAPTION,
      expect.anything(),
      RECIPE_ID,
      URL_UNDER_TEST,
      HOUSEHOLD
    );
    expect(boundary.downloadVideoAudio).not.toHaveBeenCalled();
    expect(boundary.transcribe).not.toHaveBeenCalled();
  });

  it("transcribes a video post whose long caption the Decision Model is sure holds no recipe", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue("no");
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockResolvedValue("first, boil the water");
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await process();

    expect(boundary.transcribe).toHaveBeenCalledWith("/tmp/a.mp3");
    expect(boundary.extractRecipeFromVideo).toHaveBeenCalledTimes(1);
    expect(boundary.extractRecipeFromVideo.mock.calls[0]?.[0]).toContain("first, boil the water");
  });

  it("transcribes a video post whose short caption triage found unclear: only a clear yes skips the audio", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: SHORT_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue("unclear");
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockResolvedValue("first, boil the water");
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await process();

    // Unclear leaves the length rule in charge, and a short caption never
    // paid for an extraction before the audio under that rule.
    expect(boundary.transcribe).toHaveBeenCalledWith("/tmp/a.mp3");
    expect(boundary.extractRecipeFromVideo).toHaveBeenCalledTimes(1);
  });

  it("extracts from a long caption triage found unclear, as the length rule always did", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue("unclear");
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await process();

    expect(boundary.transcribe).not.toHaveBeenCalled();
  });

  it("asks triage about a video's caption once, and reads the audio-failure fallback off the same verdict", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: SHORT_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue("unclear");
    boundary.downloadVideoAudio.mockRejectedValue(new Error("no audio stream"));
    boundary.extractRecipeWithAI.mockResolvedValue(recipe());

    const result = await process();

    expect(result.name).toBe("Pasta");
    expect(boundary.judgeRecipe).toHaveBeenCalledTimes(1);
    expect(boundary.extractRecipeWithAI).toHaveBeenCalledWith(SHORT_CAPTION, RECIPE_ID, {
      url: URL_UNDER_TEST,
      householdCategories: HOUSEHOLD,
    });
  });

  it("does not read the caption again when it failed and the audio is refused", async () => {
    const refused = new Error("HTTP Error 403");

    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: LONG_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue("yes");
    boundary.extractRecipeFromVideo.mockRejectedValue(new AIResponseError("no recipe"));
    boundary.downloadVideoAudio.mockRejectedValue(refused);

    await expect(process()).rejects.toBe(refused);
    expect(boundary.extractRecipeFromVideo).toHaveBeenCalledTimes(1);
    expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
  });

  it("keeps the length rules when triage has no opinion", async () => {
    boundary.getVideoMetadata.mockResolvedValue(
      metadata({ videoStream: "present", duration: 47, description: SHORT_CAPTION })
    );
    boundary.judgeRecipe.mockResolvedValue(null);
    boundary.downloadVideoAudio.mockResolvedValue("/tmp/a.mp3");
    boundary.transcribe.mockResolvedValue("first, boil the water");
    boundary.extractRecipeFromVideo.mockResolvedValue(recipe());

    await process();

    // A short caption is not tried first without a Decision, as before.
    expect(boundary.transcribe).toHaveBeenCalled();
  });
});
