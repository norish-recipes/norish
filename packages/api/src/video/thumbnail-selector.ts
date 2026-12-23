import { once } from "node:events";
import fs from "node:fs/promises";
import type { OverlayOptions } from "sharp";
import sharp from "sharp";
import { z } from "zod";

import { getFfmpegPath } from "@norish/api/video/yt-dlp";
import { generateStructured } from "@norish/shared-server/ai/runtime/runtime";
import { getVideoConfig } from "@norish/shared-server/config/server-config-loader";
import { videoLogger as log } from "@norish/shared-server/logger";
import { runFfmpeg } from "@norish/shared-server/media/storage";

import type { VideoMetadata } from "./types";

const COLUMNS = 3;
const TILES = COLUMNS * 3;
/** Pixels in one tile, whatever its shape: 389×219 for a 16:9 video. */
const TILE_AREA = 85_000;
const GAP = 8;
const BACKGROUND = "#0f172a";

/** Longest all the frames of one video may take together. */
const FRAMES_TIMEOUT_MS = 20_000;
const SELECTION_TIMEOUT_MS = 30_000;
/** Enough of a title or a caption to name the dish. */
const TEXT_LENGTH = 500;

const selectionSchema = z
  .object({
    reasoning: z.string().describe("One short sentence on why this tile shows the dish best."),
    tile: z.number().int().describe("The number of the best tile, counted in reading order."),
  })
  .strict();

/**
 * Where to look in a video, in seconds: the hook teases the finished dish, the middle shows the
 * cooking, and the last third the plating.
 */
export function sampleTimes(duration: number, count: number): number[] {
  const spread = (from: number, to: number, length: number) =>
    Array.from({ length }, (_, i) => duration * (from + ((to - from) * i) / (length - 1)));

  if (duration <= 8) return spread(1 / (count + 1), count / (count + 1), count);

  if (duration <= 120) {
    const hook = [
      Math.min(1.5, duration * 0.05),
      Math.min(3.5, duration * 0.1),
      Math.min(6.5, duration * 0.18),
    ].slice(0, count - 6);

    return [...hook, duration * 0.42, ...spread(0.65, 0.96, 5)];
  }

  return [2, 6, duration * 0.3, duration * 0.55, ...spread(0.75, 0.98, count - 4)];
}

/** The frames ffmpeg could read at `times`, in that order. */
export async function extractFrames(
  videoPath: string,
  times: number[],
  ffmpegPath: string,
  ended: AbortSignal
): Promise<Buffer[]> {
  const deadline = Date.now() + FRAMES_TIMEOUT_MS;
  const frames: Buffer[] = [];

  // From the end, so a slow server that runs out of time still has the plating.
  for (const [index, time] of [...times].reverse().entries()) {
    const timeLeft = deadline - Date.now();

    if (ended.aborted || timeLeft <= 0) break;

    // Beside the video, where the scheduled cleanup finds what a stopped server left.
    const framePath = `${videoPath}-frame-${index}.jpg`;

    try {
      await runFfmpeg(
        ffmpegPath,
        [
          // One decoder thread: each holds its own frames, which adds up for a 4K video.
          ...["-threads", "1", "-ss", time.toFixed(2), "-i", videoPath],
          ...["-frames:v", "1", "-q:v", "2"],
          ...["-vf", "scale=min(1280\\,iw):min(720\\,ih):force_original_aspect_ratio=decrease"],
          framePath,
        ],
        timeLeft
      );
      // Past the last frame ffmpeg writes nothing and still exits with 0.
      frames.unshift(await fs.readFile(framePath));
    } catch (err) {
      log.debug({ err, time }, "Could not take a frame from the video");
    } finally {
      await fs.rm(framePath, { force: true });
    }
  }

  return frames;
}

/** One picture with `images` in reading order, and the ones on it: an unreadable one gets no tile. */
export async function buildContactSheet(
  images: Buffer[],
  ratio: number
): Promise<{ sheet: Buffer; shown: Buffer[] }> {
  const width = Math.round(Math.sqrt(TILE_AREA * ratio));
  const height = Math.round(Math.sqrt(TILE_AREA / ratio));
  const shown: Buffer[] = [];
  const tiles: OverlayOptions[] = [];

  for (const image of images) {
    try {
      const input = await sharp(image)
        .rotate()
        .resize(width, height, { fit: "contain", background: BACKGROUND })
        .jpeg({ quality: 90 })
        .toBuffer();

      tiles.push({
        input,
        left: GAP + (shown.length % COLUMNS) * (width + GAP),
        top: GAP + Math.floor(shown.length / COLUMNS) * (height + GAP),
      });
      shown.push(image);
    } catch (err) {
      log.debug({ err }, "Could not read a picture for the contact sheet");
    }
  }

  const sheet = await sharp({
    create: {
      width: GAP + COLUMNS * (width + GAP),
      height: GAP + Math.ceil(shown.length / COLUMNS) * (height + GAP),
      channels: 3,
      background: BACKGROUND,
    },
  })
    .composite(tiles)
    .jpeg({ quality: 85 })
    .toBuffer();

  return { sheet, shown };
}

/** The number of the tile the vision model picks, from 1. */
async function askForTile(sheet: Buffer, count: number, metadata: VideoMetadata): Promise<number> {
  const caption = metadata.description.trim().slice(0, TEXT_LENGTH);
  const { tile, reasoning } = await generateStructured({
    prompt: "video-thumbnail-selection",
    schema: selectionSchema,
    images: [{ data: sheet.toString("base64"), mimeType: "image/jpeg" }],
    timeoutMs: SELECTION_TIMEOUT_MS,
    sections: [
      `Tiles: ${count}`,
      `Video title: ${metadata.title.trim().slice(0, TEXT_LENGTH)}`,
      ...(caption ? [`Video caption:\n${caption}`] : []),
    ],
  });

  log.info({ tile, count, reasoning }, "AI picked the recipe's image from the video");

  return tile;
}

/**
 * The recipe's image as the vision model picks it from the video's frames and the platform's
 * thumbnail, once `recipeRead` resolves. Never rejects: null keeps that thumbnail, and without one
 * a plating frame stands in.
 */
export async function selectThumbnail(
  downloading: Promise<{ filePath: string; duration: number | null } | null>,
  metadata: VideoMetadata,
  loadThumbnail: () => Promise<Buffer | null>,
  recipeRead: Promise<void>,
  ended: AbortSignal
): Promise<Buffer | null> {
  let fallback: Buffer | null = null;

  try {
    const file = await downloading;
    const duration = file?.duration || metadata.duration;

    if (!file || !duration || ended.aborted) return null;

    const ffmpegPath = getFfmpegPath();

    if (!ffmpegPath || (await getVideoConfig())?.selectThumbnail === false) return null;

    const thumbnail = await loadThumbnail();
    const times = sampleTimes(duration, thumbnail ? TILES - 1 : TILES);
    const frames = await extractFrames(file.filePath, times, ffmpegPath, ended);

    if (!frames[0]) return null;
    if (!thumbnail) fallback = frames.at(-2) ?? frames[0];

    const { width, height } = await sharp(frames[0]).metadata();
    const images = thumbnail ? [thumbnail, ...frames] : frames;
    const { sheet, shown } = await buildContactSheet(images, width / height);

    if (shown.length < 2 || ended.aborted) return fallback;

    // Some providers take one request at a time, so the recipe goes first.
    await Promise.race([recipeRead, once(ended, "abort")]);
    if (ended.aborted) return fallback;

    const tile = await askForTile(sheet, shown.length, metadata);

    return shown[tile - 1] ?? fallback;
  } catch (err) {
    log.warn({ err }, "Could not pick the recipe's image from the video");

    return fallback;
  }
}
