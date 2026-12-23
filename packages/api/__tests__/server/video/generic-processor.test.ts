// @vitest-environment node
/**
 * When the generic processor (TikTok and other sites) reads a video's
 * description alone: only when the video held no speech, never when the
 * transcription provider failed (#513).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import { GenericVideoProcessor } from "@norish/api/video/processors/generic";
import {
  AIProviderError,
  AIResponseError,
  EmptyTranscriptError,
} from "@norish/shared-server/ai/runtime/errors";

const boundary = vi.hoisted(() => ({
  getVideoMetadata: vi.fn(),
  transcribe: vi.fn(),
  extractRecipeFromVideo: vi.fn(),
  extractAudio: vi.fn(),
  downloadVideoAudio: vi.fn(),
  judgeRecipe: vi.fn(),
  extractRecipeWithAI: vi.fn(),
}));

vi.mock("@norish/api/video/yt-dlp", () => ({
  getVideoMetadata: boundary.getVideoMetadata,
  validateVideoLength: vi.fn(),
  downloadVideo: vi.fn().mockResolvedValue({ filePath: "/tmp/v.mp4", extension: ".mp4" }),
  extractAudio: boundary.extractAudio,
  downloadVideoAudio: boundary.downloadVideoAudio,
  getFfmpegPath: () => null,
}));

vi.mock("@norish/shared-server/media/storage", () => ({
  convertToMp4: vi.fn().mockResolvedValue({ filePath: "/tmp/v.mp4", converted: false }),
  saveVideoFile: vi.fn().mockResolvedValue({ video: "recipes/recipe-1/v.mp4", duration: 15 }),
}));

vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({ transcribe: boundary.transcribe }));
vi.mock("@norish/api/video/normalizer", () => ({
  extractRecipeFromVideo: boundary.extractRecipeFromVideo,
}));
vi.mock("@norish/api/parser/import-triage", () => ({ judgeRecipe: boundary.judgeRecipe }));
vi.mock("@norish/api/parser/recipe-extraction", () => ({
  extractRecipeWithAI: boundary.extractRecipeWithAI,
}));
vi.mock("@norish/api/video/cleanup", () => ({ cleanupFile: vi.fn() }));
vi.mock("@norish/shared-server/logger", () => ({
  videoLogger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const DESCRIPTION = "Garlic bread. INGREDIENTS: 400 g flour, 235 ml milk. INSTRUCTIONS: Bake.";

function process() {
  return new GenericVideoProcessor().process({
    url: "https://vm.tiktok.com/abc/",
    recipeId: "recipe-1",
    householdCategories: [],
  });
}

function withDescription(description: string) {
  boundary.getVideoMetadata.mockResolvedValue({
    metadata: {
      title: "Garlic bread",
      description,
      duration: 15,
      thumbnail: "",
      videoStream: "present",
    },
    info: {},
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  withDescription(DESCRIPTION);
  boundary.judgeRecipe.mockResolvedValue(null);
  boundary.extractAudio.mockResolvedValue("/tmp/a.mp3");
  boundary.extractRecipeFromVideo.mockResolvedValue({
    name: "Garlic bread",
  } as FullRecipeInsertDTO);
});

describe("a description that clearly holds a recipe", () => {
  it("is extracted without transcribing the video", async () => {
    withDescription(DESCRIPTION.repeat(4));
    boundary.extractRecipeFromVideo.mockResolvedValue({
      name: "Garlic bread",
      steps: [{ step: "Bake.", systemUsed: "metric", order: 0 }],
    });

    await expect(process()).resolves.toMatchObject({ name: "Garlic bread" });
    expect(boundary.transcribe).not.toHaveBeenCalled();
  });
});

describe("a video with speech", () => {
  it("extracts from the transcript and the description together", async () => {
    boundary.transcribe.mockResolvedValue("first, warm the milk");

    await expect(process()).resolves.toMatchObject({ name: "Garlic bread" });
    expect(boundary.extractRecipeFromVideo.mock.calls[0]![0]).toBe(
      `first, warm the milk\n\n---\n\n${DESCRIPTION}`
    );
  });
});

describe("a video without speech", () => {
  beforeEach(() => {
    boundary.transcribe.mockRejectedValue(new EmptyTranscriptError());
  });

  it("extracts from the description alone", async () => {
    await expect(process()).resolves.toMatchObject({
      name: "Garlic bread",
      videos: [{ video: "recipes/recipe-1/v.mp4", duration: 15, order: 0 }],
    });
    expect(boundary.extractRecipeFromVideo.mock.calls[0]![0]).toBe(DESCRIPTION);
  });

  it("does not read a description again that already held no recipe", async () => {
    withDescription(DESCRIPTION.repeat(4));
    boundary.extractRecipeFromVideo.mockRejectedValue(new AIResponseError("no recipe"));

    await expect(process()).rejects.toBeInstanceOf(EmptyTranscriptError);
    expect(boundary.extractRecipeFromVideo).toHaveBeenCalledTimes(1);
  });

  it("fails the import when the Decision Model is sure the description holds no recipe", async () => {
    boundary.judgeRecipe.mockResolvedValue("no");

    await expect(process()).rejects.toBeInstanceOf(EmptyTranscriptError);
    expect(boundary.extractRecipeFromVideo).not.toHaveBeenCalled();
  });

  it("fails the import when there is no description either", async () => {
    withDescription("   ");

    await expect(process()).rejects.toBeInstanceOf(EmptyTranscriptError);
    expect(boundary.extractRecipeFromVideo).not.toHaveBeenCalled();
  });
});

it("fails the import when the audio can't be had, without reading the description", async () => {
  const refused = new Error("HTTP Error 403");

  boundary.extractAudio.mockRejectedValue(new Error("ffmpeg failed"));
  boundary.downloadVideoAudio.mockRejectedValue(refused);

  await expect(process()).rejects.toBe(refused);
  expect(boundary.extractRecipeWithAI).not.toHaveBeenCalled();
});

describe("a transcription that fails", () => {
  it.each([
    ["the provider is unreachable", new AIProviderError("unreachable", { retryable: true })],
    ["the response is unusable", new AIResponseError("malformed transcription response")],
  ])("fails the import without reading the description when %s", async (_, failure) => {
    boundary.transcribe.mockRejectedValue(failure);

    await expect(process()).rejects.toBe(failure);
    expect(boundary.extractRecipeFromVideo).not.toHaveBeenCalled();
  });
});
