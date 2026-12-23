// @vitest-environment node
/**
 * How often one import makes yt-dlp extract the page, which takes 30 seconds or more on a slow
 * server (#804). Everything is real but yt-dlp itself, the AI and the saved recipe folder.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { FacebookProcessor } from "@norish/api/video/processors/facebook";
import { GenericVideoProcessor } from "@norish/api/video/processors/generic";
import { InstagramProcessor } from "@norish/api/video/processors/instagram";
import { YouTubeProcessor } from "@norish/api/video/processors/youtube";
import {
  downloadCaptions,
  downloadVideo,
  downloadVideoAudio,
  getVideoMetadata,
  YT_DLP_TIMEOUT_MS,
} from "@norish/api/video/yt-dlp";
import { AIProviderError } from "@norish/shared-server/ai/runtime/errors";
import { getFfmpegPath } from "@norish/shared-server/media/ffmpeg";

const fake = vi.hoisted(() => ({ dir: "" }));
const ai = vi.hoisted(() => ({ transcribe: vi.fn(), extractRecipeFromVideo: vi.fn() }));

// A yt-dlp that answers from `info.json`, copies a real video, and writes a line per run to `runs`.
vi.mock("@norish/config/env-config-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/config/env-config-server")>();
  const fs = await import("node:fs");
  const os = await import("node:os");
  const nodePath = await import("node:path");

  fake.dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "yt-dlp-extractions-"));
  fs.writeFileSync(
    nodePath.join(fake.dir, "yt-dlp"),
    `#!/bin/sh
prev=; for a in "$@"; do
  [ "$prev" = -o ] && out=$a
  [ "$prev" = --load-info-json ] && info=$a
  prev=$a
done
echo "$*" >> "${fake.dir}/args"
case "$*" in *--dump-json*) kind=probe ;; *--write-auto-sub*) kind=captions ;; *-x*) kind=audio ;; *) kind=video ;; esac
if [ -n "$info" ]; then
  cat > "${fake.dir}/stdin"
  echo "$kind info" >> "${fake.dir}/runs"
  [ -f "${fake.dir}/expired" ] && { echo "ERROR: HTTP Error 403: Forbidden" >&2; exit 1; }
else
  echo "$kind page" >> "${fake.dir}/runs"
fi
case $kind in
  captions)
    [ -f "${fake.dir}/refused-captions" ] && { echo half > "$out.en.vtt.part"; exit 1; } ;;
  probe) cat "${fake.dir}/info.json" ;;
  audio)
    [ -f "${fake.dir}/refused-audio" ] && exit 1
    echo sound > "$out" ;;
  video)
    [ -f "${fake.dir}/slow" ] && sleep 0.5
    echo > "${fake.dir}/done"
    cp "${fake.dir}/$(cat "${fake.dir}/video")" "\${out%.%(ext)s}.mp4" ;;
esac
exit 0
`,
    { mode: 0o755 }
  );

  return {
    ...actual,
    SERVER_CONFIG: { ...actual.SERVER_CONFIG, YT_DLP_BIN_DIR: fake.dir, UPLOADS_DIR: fake.dir },
  };
});
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getVideoConfig: async () => ({ maxLengthSeconds: 120 }),
  getMaxVideoFileSize: async () => 52_428_800,
}));
vi.mock("@norish/api/parser/import-triage", () => ({ judgeRecipe: async () => null }));
vi.mock("@norish/api/parser/fetch", () => ({ fetchRenderedPage: vi.fn() }));
vi.mock("@norish/api/parser/recipe-extraction", () => ({ extractRecipeWithAI: vi.fn() }));
vi.mock("@norish/api/video/normalizer", () => ({
  extractRecipeFromVideo: ai.extractRecipeFromVideo,
}));
vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({ transcribe: ai.transcribe }));

const PROCESSORS = [
  ["Instagram", new InstagramProcessor()],
  ["Facebook", new FacebookProcessor()],
  ["YouTube", new YouTubeProcessor()],
  ["generic", new GenericVideoProcessor()],
] as const;

const runs = () => readFileSync(`${fake.dir}/runs`, "utf8").trim().split("\n");
const pageRuns = () => runs().filter((run) => run.endsWith(" page"));

function process(processor: (typeof PROCESSORS)[number][1]) {
  return processor.process({
    url: "https://video.example/v",
    recipeId: "recipe-1",
    householdCategories: [],
  });
}

function describeWith(description: string, duration: number | null = null, formats?: object[]) {
  writeFileSync(
    `${fake.dir}/info.json`,
    JSON.stringify({ title: "Pasta", description, duration, vcodec: "h264", formats })
  );
}

beforeAll(() => {
  const ffmpeg = getFfmpegPath()!;
  const make = (name: string, ...sound: string[]) =>
    execFileSync(ffmpeg, [
      ...["-v", "error", "-f", "lavfi", "-i", "testsrc=duration=3:size=64x64:rate=5", ...sound],
      ...["-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(fake.dir, name)],
    ]);

  make("speech.mp4", "-f", "lavfi", "-i", "sine=duration=3", "-c:a", "aac");
  make("silent.mp4");
});

afterAll(() => rmSync(fake.dir, { recursive: true, force: true }));

beforeEach(() => {
  vi.clearAllMocks();
  for (const file of ["expired", "refused-audio", "refused-captions", "slow", "done"])
    rmSync(`${fake.dir}/${file}`, { force: true });
  writeFileSync(`${fake.dir}/runs`, "");
  writeFileSync(`${fake.dir}/args`, "");
  writeFileSync(`${fake.dir}/video`, "speech.mp4");
  describeWith("Pasta!");
  ai.transcribe.mockResolvedValue("first, boil the water");
  ai.extractRecipeFromVideo.mockResolvedValue({ name: "Pasta", steps: [] });
});

/** Every file the import left in the temp folder. */
const leftovers = () => readdirSync(`${fake.dir}/video-temp`);

describe("one import", () => {
  it.each(PROCESSORS)("extracts the page once for %s", async (name, processor) => {
    await expect(process(processor)).resolves.toMatchObject({
      // The site gave no length, so the file's own is saved.
      videos: [{ duration: 3 }],
    });

    expect(pageRuns()).toEqual(["probe page"]);
    expect(runs()).toContain("video info");
    // The info holds cookies, so it never touches the disk.
    expect(JSON.parse(readFileSync(`${fake.dir}/stdin`, "utf8"))).toMatchObject({ title: "Pasta" });
    expect(readFileSync(`${fake.dir}/args`, "utf8")).toContain("--load-info-json - --");
    expect(runs()).toHaveLength(name === "YouTube" ? 3 : 2);
    expect(leftovers()).toEqual([]);
    // The audio came from the downloaded video.
    expect(ai.transcribe).toHaveBeenCalledWith(expect.stringMatching(/video-temp\/audio-.*\.mp3$/));
  });

  it("reads the page again when the probed media URL is refused", async () => {
    writeFileSync(`${fake.dir}/expired`, "");

    await expect(process(new GenericVideoProcessor())).resolves.toMatchObject({
      videos: [{ duration: 3 }],
    });
    expect(runs()).toEqual(["probe page", "video info", "video page"]);
    expect(leftovers()).toEqual([]);
  });

  it("treats a video without an audio stream as one without speech", async () => {
    writeFileSync(`${fake.dir}/video`, "silent.mp4");
    // A storyboard has neither stream.
    describeWith("Pasta!", null, [{ vcodec: "h264" }, { vcodec: "none", acodec: "none" }]);

    await process(new GenericVideoProcessor());

    expect(ai.transcribe).not.toHaveBeenCalled();
    expect(ai.extractRecipeFromVideo.mock.calls.map(([text]) => text)).toEqual(["Pasta!"]);
    expect(runs()).toHaveLength(2);
  });

  it("downloads the audio a site keeps apart from a video file without any", async () => {
    writeFileSync(`${fake.dir}/video`, "silent.mp4");
    describeWith("Pasta!", null, [
      { vcodec: "h264", acodec: "none" },
      { vcodec: "none", acodec: "mp4a.40.2" },
    ]);

    await process(new GenericVideoProcessor());

    expect(runs()).toEqual(["probe page", "video info", "audio info"]);
    expect(ai.transcribe).toHaveBeenCalled();
  });

  it("downloads the audio when the video could not be downloaded", async () => {
    writeFileSync(`${fake.dir}/video`, "missing.mp4");

    const recipe = await process(new GenericVideoProcessor());

    expect(recipe.videos).toBeUndefined();
    expect(ai.transcribe).toHaveBeenCalled();
    expect(runs().at(-1)).toBe("audio info");
    expect(leftovers()).toEqual([]);
  });

  it("reads the caption while the video downloads", async () => {
    describeWith("A recipe. ".repeat(30));
    let downloaded = true;

    writeFileSync(`${fake.dir}/slow`, "");
    ai.extractRecipeFromVideo.mockImplementation(async () => {
      downloaded = readdirSync(fake.dir).includes("done");

      return { name: "Pasta", steps: [{ step: "Boil.", systemUsed: "metric", order: 0 }] };
    });

    await expect(process(new GenericVideoProcessor())).resolves.toMatchObject({
      videos: [{ duration: 3 }],
    });
    expect(downloaded).toBe(false);
    expect(ai.transcribe).not.toHaveBeenCalled();
  });

  it("fails when the AI provider fails, once the download has ended and is cleaned up", async () => {
    describeWith("A recipe. ".repeat(30));
    writeFileSync(`${fake.dir}/slow`, "");
    ai.extractRecipeFromVideo.mockRejectedValue(new AIProviderError("down", { retryable: true }));

    await expect(process(new GenericVideoProcessor())).rejects.toBeInstanceOf(AIProviderError);
    expect(readdirSync(fake.dir)).toContain("done");
    expect(leftovers()).toEqual([]);
  });

  it("refuses a video over the maximum length before any download", async () => {
    describeWith("Pasta!", 121);

    await expect(process(new GenericVideoProcessor())).rejects.toThrow(
      "Video exceeds maximum length of 2:00 (actual: 2:01)"
    );
    expect(runs()).toEqual(["probe page"]);
  });
});

it("gives the second run only the time the first one left", async () => {
  const timers = vi.spyOn(globalThis, "setTimeout");

  writeFileSync(`${fake.dir}/expired`, "");
  await downloadVideo("https://video.example/v", undefined, {});

  const [first, second] = timers.mock.calls.flatMap(([, ms]) => (ms && ms > 60_000 ? [ms] : []));

  timers.mockRestore();
  expect(first).toBe(YT_DLP_TIMEOUT_MS);
  expect(second).toBeLessThan(YT_DLP_TIMEOUT_MS);
});

it("removes what a failed captions run left", async () => {
  writeFileSync(`${fake.dir}/refused-captions`, "");

  await expect(downloadCaptions("https://video.example/v")).resolves.toBeNull();
  expect(leftovers().filter((file) => file.startsWith("caption"))).toEqual([]);
});

describe("a page with several videos", () => {
  it.each([
    ["video", downloadVideo],
    ["audio, in every format,", downloadVideoAudio],
  ])("downloads only the chosen one's %s from its info and from the page", async (_, download) => {
    writeFileSync(`${fake.dir}/expired`, "");
    writeFileSync(`${fake.dir}/refused-audio`, "");
    writeFileSync(
      `${fake.dir}/info.json`,
      [
        { title: "Photo", vcodec: "none", ext: "jpg", playlist_index: 1 },
        { title: "Clip", vcodec: "h264", ext: "mp4", playlist_index: 2 },
      ]
        .map((entry) => JSON.stringify(entry))
        .join("\n")
    );

    const { info } = await getVideoMetadata("https://video.example/v");

    await download("https://video.example/v", undefined, info).catch(() => {});

    const downloads = readFileSync(`${fake.dir}/args`, "utf8").trim().split("\n").slice(1);

    expect(info).toMatchObject({ title: "Clip" });
    expect(downloads).toHaveLength(download === downloadVideo ? 2 : 4);
    for (const args of downloads) expect(args).toContain("--playlist-items 2 ");
  });
});
