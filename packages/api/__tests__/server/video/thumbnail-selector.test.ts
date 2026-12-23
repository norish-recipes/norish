// @vitest-environment node
/**
 * Which picture a video's recipe gets. ffmpeg, sharp and the saved files are real; yt-dlp, the
 * network and the AI are not.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { VideoMetadata } from "@norish/api/video/types";
import { FacebookProcessor } from "@norish/api/video/processors/facebook";
import { GenericVideoProcessor } from "@norish/api/video/processors/generic";
import { InstagramProcessor } from "@norish/api/video/processors/instagram";
import { YouTubeProcessor } from "@norish/api/video/processors/youtube";
import { extractFrames, sampleTimes, selectThumbnail } from "@norish/api/video/thumbnail-selector";
import { AIDisabledError, AIProviderError } from "@norish/shared-server/ai/runtime/errors";
import { getFfmpegPath } from "@norish/shared-server/media/ffmpeg";

const dirs = vi.hoisted(() => ({ root: "" }));
const mocked = vi.hoisted(() => ({
  generateStructured: vi.fn(),
  transcribe: vi.fn(),
  extractRecipeFromVideo: vi.fn(),
  extractRecipeWithAI: vi.fn(),
  getVideoMetadata: vi.fn(),
  downloadVideo: vi.fn(),
  getVideoConfig: vi.fn(),
  guardedFetch: vi.fn(),
}));

vi.mock("@norish/config/env-config-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/config/env-config-server")>();
  const fs = await import("node:fs");
  const os = await import("node:os");
  const nodePath = await import("node:path");

  dirs.root = fs.mkdtempSync(nodePath.join(os.tmpdir(), "thumbnail-selector-"));

  return { ...actual, SERVER_CONFIG: { ...actual.SERVER_CONFIG, UPLOADS_DIR: dirs.root } };
});
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getVideoConfig: mocked.getVideoConfig,
  getMaxVideoFileSize: async () => 52_428_800,
  getPageRenderersConfig: async () => ({ allowPrivateAddresses: false }),
}));
vi.mock("@norish/shared-server/private-addresses", () => ({ guardedFetch: mocked.guardedFetch }));
vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({
  generateStructured: mocked.generateStructured,
  transcribe: mocked.transcribe,
}));
vi.mock("@norish/api/video/normalizer", () => ({
  extractRecipeFromVideo: mocked.extractRecipeFromVideo,
}));
vi.mock("@norish/api/parser/recipe-extraction", () => ({
  extractRecipeWithAI: mocked.extractRecipeWithAI,
}));
vi.mock("@norish/api/parser/import-triage", () => ({ judgeRecipe: async () => null }));
vi.mock("@norish/api/parser/fetch", () => ({ fetchRenderedPage: vi.fn() }));
vi.mock("@norish/api/video/yt-dlp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/api/video/yt-dlp")>()),
  getVideoMetadata: mocked.getVideoMetadata,
  downloadVideo: mocked.downloadVideo,
  downloadCaptions: async () => null,
}));

const RECIPE_ID = "0c7fcd0e-4f1a-4f5f-9a5e-92b1a54d21aa";
const LENGTH = 40;
const METADATA: VideoMetadata = {
  title: "Pesto reel",
  description: "Quick pesto pasta. ".repeat(20),
  duration: LENGTH,
  thumbnail: "https://cdn.test/thumb.jpg",
  videoStream: "present",
};
const ffmpeg = getFfmpegPath()!;
const running = new AbortController().signal;
const clip = () => path.join(dirs.root, "clip.mp4");
const recipeDir = () => path.join(dirs.root, "recipes", RECIPE_ID);
let thumbnail: Buffer;

/** The second a frame was taken at: the clip fades from black to white over its whole length. */
async function secondOf(frame: Buffer | null): Promise<number> {
  const { channels } = await sharp(frame!).greyscale().stats();

  return (channels[0]!.mean / 255) * LENGTH;
}

const picks = (tile: number) =>
  mocked.generateStructured.mockResolvedValue({ reasoning: "The dish.", tile });

/** Whether the model is asked within the time the frames of the test clip take. */
const askedTooEarly = () =>
  vi
    .waitFor(() => expect(mocked.generateStructured).toHaveBeenCalled(), { timeout: 3000 })
    .then(() => true)
    .catch(() => false);

function select(
  over: {
    thumbnail?: Buffer | null;
    title?: string;
    read?: Promise<void>;
    ended?: AbortSignal;
  } = {}
) {
  const picture = over.thumbnail === undefined ? thumbnail : over.thumbnail;

  return selectThumbnail(
    Promise.resolve({ filePath: clip(), duration: LENGTH }),
    { ...METADATA, title: over.title ?? METADATA.title },
    async () => picture,
    over.read ?? Promise.resolve(),
    over.ended ?? running
  );
}

beforeAll(async () => {
  execFileSync(ffmpeg, [
    ...["-v", "error", "-f", "lavfi", "-i", `color=white:duration=${LENGTH}:size=160x90:rate=10`],
    ...["-vf", `fade=in:st=0:d=${LENGTH}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", clip()],
  ]);
  thumbnail = await sharp({ create: { width: 90, height: 90, channels: 3, background: "#c33" } })
    .jpeg()
    .toBuffer();
});

afterAll(() => {
  rmSync(dirs.root, { recursive: true, force: true });
});

beforeEach(() => {
  vi.resetAllMocks();
  mocked.getVideoConfig.mockResolvedValue({ maxLengthSeconds: 120, selectThumbnail: true });
});

// After success and failure alike.
afterEach(() => expect(readdirSync(dirs.root).filter((f) => f.endsWith(".jpg"))).toEqual([]));

describe("sampleTimes", () => {
  it.each([
    [5, 9],
    [40, 8],
    [40, 9],
    [600, 8],
    [600, 9],
  ])("spreads the frames of a %i second video over %i ascending times", (duration, count) => {
    const times = sampleTimes(duration, count);

    expect(times).toHaveLength(count);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(0);
    expect(times.at(-1)).toBeLessThan(duration);
  });
});

it("leaves out a frame ffmpeg writes nothing for, keeping the order", async () => {
  const frames = await extractFrames(clip(), [5, LENGTH + 10, 20], ffmpeg, running);
  const seconds = await Promise.all(frames.map(secondOf));

  expect(seconds.map(Math.round)).toEqual([5, 20]);
});

describe("selectThumbnail", () => {
  it("offers the platform's thumbnail as the first of nine tiles, in one request", async () => {
    picks(1);

    await expect(select()).resolves.toBe(thumbnail);
    expect(mocked.generateStructured).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        prompt: "video-thumbnail-selection",
        timeoutMs: 30_000,
        sections: expect.arrayContaining(["Tiles: 9", "Video title: Pesto reel"]),
      })
    );
  });

  it("returns the frame behind the picked tile", async () => {
    picks(4);

    // Tile 4 comes after the thumbnail and two hook frames: 42% into the video.
    expect(await secondOf(await select())).toBeCloseTo(LENGTH * 0.42, 0);
  });

  it("numbers the tiles after a picture that can't be read is left out", async () => {
    picks(3);

    expect(await secondOf(await select({ thumbnail: Buffer.from("not a picture") }))).toBeCloseTo(
      LENGTH * 0.42,
      0
    );
    expect(mocked.generateStructured.mock.calls[0]![0].sections).toContain("Tiles: 8");
  });

  it("fills all nine tiles with frames when there is no thumbnail", async () => {
    picks(4);

    expect(await secondOf(await select({ thumbnail: null }))).toBeCloseTo(LENGTH * 0.42, 0);
    expect(mocked.generateStructured.mock.calls[0]![0].sections).toContain("Tiles: 9");
  });

  it.each([
    ["AI is off", () => mocked.generateStructured.mockRejectedValue(new AIDisabledError())],
    [
      "the model times out or can't read images",
      () =>
        mocked.generateStructured.mockRejectedValue(new AIProviderError("no", { retryable: true })),
    ],
    ["the answer is below the first tile", () => picks(0)],
    ["the answer is past the last tile", () => picks(10)],
  ])("keeps the thumbnail, or else a plating frame, when %s", async (_, arrange) => {
    arrange();

    await expect(select()).resolves.toBeNull();
    const second = await secondOf(await select({ thumbnail: null }));

    expect(second / LENGTH).toBeGreaterThan(0.8);
    expect(second / LENGTH).toBeLessThan(0.95);
  });

  it("asks nothing when no frame can be taken", async () => {
    await expect(
      selectThumbnail(
        Promise.resolve({ filePath: "/missing.mp4", duration: LENGTH }),
        METADATA,
        async () => thumbnail,
        Promise.resolve(),
        running
      )
    ).resolves.toBeNull();
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("asks nothing for a video of unknown length, or one that was not downloaded", async () => {
    const load = vi.fn();
    const unmeasured = { ...METADATA, duration: 0 };
    const file = { filePath: clip(), duration: null };

    await expect(
      selectThumbnail(Promise.resolve(file), unmeasured, load, Promise.resolve(), running)
    ).resolves.toBeNull();
    await expect(
      selectThumbnail(Promise.resolve(null), METADATA, load, Promise.resolve(), running)
    ).resolves.toBeNull();
    expect(load).not.toHaveBeenCalled();
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("does nothing when the administrator turned it off", async () => {
    mocked.getVideoConfig.mockResolvedValue({ selectThumbnail: false });

    await expect(select({ thumbnail: null })).resolves.toBeNull();
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("asks nothing once the import has ended without a recipe", async () => {
    const ended = new AbortController();
    const selecting = select({ read: new Promise(() => {}), ended: ended.signal });

    await askedTooEarly();
    ended.abort();

    await expect(selecting).resolves.toBeNull();
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("sends only the start of a long title", async () => {
    picks(1);
    await select({ title: "x".repeat(2000) });

    expect(mocked.generateStructured.mock.calls[0]![0].sections).toContain(
      `Video title: ${"x".repeat(500)}`
    );
  });
});

describe("one import", () => {
  const recipe = (steps: number) => ({
    name: "Pesto",
    steps: Array.from({ length: steps }, () => ({ step: "Boil.", systemUsed: "metric", order: 0 })),
  });
  const run = (processor: { process: GenericVideoProcessor["process"] }) =>
    processor.process({
      url: "https://video.example/v",
      recipeId: RECIPE_ID,
      householdCategories: [],
    });
  const savedImages = () => readdirSync(recipeDir()).filter((file) => file.endsWith(".jpg"));
  const savedImage = (saved: { images?: { image: string }[] }) =>
    readFileSync(path.join(recipeDir(), path.basename(saved.images![0]!.image)));

  beforeEach(() => {
    rmSync(recipeDir(), { recursive: true, force: true });
    mocked.getVideoMetadata.mockResolvedValue({ metadata: METADATA, info: {} });
    mocked.downloadVideo.mockImplementation(async () => {
      const filePath = path.join(dirs.root, "download.mp4");

      copyFileSync(clip(), filePath);

      return { filePath, extension: ".mp4" };
    });
    mocked.guardedFetch.mockImplementation(
      async () =>
        new Response(new Uint8Array(thumbnail), { headers: { "content-type": "image/jpeg" } })
    );
    mocked.extractRecipeFromVideo.mockImplementation(async () => recipe(1));
    mocked.extractRecipeWithAI.mockImplementation(async () => recipe(1));
    picks(4);
  });

  it.each([
    ["Instagram", new InstagramProcessor()],
    ["Facebook", new FacebookProcessor()],
    ["another site", new GenericVideoProcessor()],
  ])("saves only the picked frame for %s", async (_, processor) => {
    const saved = await run(processor);

    expect(saved.images).toHaveLength(1);
    expect(await secondOf(savedImage(saved))).toBeCloseTo(LENGTH * 0.42, 0);
    expect(savedImages()).toHaveLength(1);
    expect(mocked.guardedFetch).toHaveBeenCalledTimes(1);
  });

  it("picks once when the recipe is extracted twice", async () => {
    // A caption without steps sends the import on to the speech.
    mocked.extractRecipeFromVideo.mockImplementationOnce(async () => recipe(0));
    mocked.transcribe.mockResolvedValue("boil the pasta");
    mocked.getVideoMetadata.mockResolvedValue({
      metadata: METADATA,
      info: { formats: [{ vcodec: "none", acodec: "mp4a" }] },
    });
    const downloadAudio = vi
      .spyOn(await import("@norish/api/video/yt-dlp"), "downloadVideoAudio")
      .mockResolvedValue("/missing.mp3");

    await run(new GenericVideoProcessor());

    downloadAudio.mockRestore();
    expect(mocked.extractRecipeFromVideo).toHaveBeenCalledTimes(2);
    expect(mocked.generateStructured).toHaveBeenCalledTimes(1);
    expect(mocked.guardedFetch).toHaveBeenCalledTimes(1);
  });

  it("downloads the thumbnail once when it is kept", async () => {
    mocked.generateStructured.mockRejectedValue(new AIProviderError("down", { retryable: true }));

    const saved = await run(new GenericVideoProcessor());

    expect((await sharp(savedImage(saved)).metadata()).width).toBe(90);
    expect(savedImages()).toHaveLength(1);
    expect(mocked.guardedFetch).toHaveBeenCalledTimes(1);
  });

  it("keeps YouTube's own thumbnail", async () => {
    const saved = await run(new YouTubeProcessor());

    expect((await sharp(savedImage(saved)).metadata()).width).toBe(90);
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("keeps a photo post's own picture", async () => {
    mocked.getVideoMetadata.mockResolvedValue({
      metadata: { ...METADATA, videoStream: "absent" },
      info: {},
    });

    const saved = await run(new InstagramProcessor());

    expect((await sharp(savedImage(saved)).metadata()).width).toBe(90);
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("asks for the picture only after the recipe has been read", async () => {
    let early = true;

    mocked.extractRecipeFromVideo.mockImplementation(async () => {
      early = await askedTooEarly();

      return recipe(1);
    });

    const saved = await run(new GenericVideoProcessor());

    expect(early).toBe(false);
    expect(mocked.generateStructured).toHaveBeenCalledTimes(1);
    expect(await secondOf(savedImage(saved))).toBeCloseTo(LENGTH * 0.42, 0);
  });

  it("asks nothing when the extraction fails after the download has finished", async () => {
    mocked.extractRecipeFromVideo.mockImplementation(async () => {
      await askedTooEarly();
      throw new AIProviderError("down", { retryable: true });
    });

    await expect(run(new GenericVideoProcessor())).rejects.toBeInstanceOf(AIProviderError);
    expect(mocked.guardedFetch).toHaveBeenCalled();
    expect(mocked.generateStructured).not.toHaveBeenCalled();
  });

  it("asks nothing and saves nothing when the extraction failed first", async () => {
    const download = mocked.downloadVideo.getMockImplementation()!;

    mocked.extractRecipeFromVideo.mockRejectedValue(
      new AIProviderError("down", { retryable: true })
    );
    mocked.downloadVideo.mockImplementation(async () => {
      await vi.waitFor(() => expect(mocked.extractRecipeFromVideo).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 50));

      return download();
    });

    await expect(run(new GenericVideoProcessor())).rejects.toBeInstanceOf(AIProviderError);
    expect(mocked.generateStructured).not.toHaveBeenCalled();
    expect(mocked.guardedFetch).not.toHaveBeenCalled();
    expect(() => readdirSync(recipeDir())).toThrow();
  });
});
