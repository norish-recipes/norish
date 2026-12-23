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

/** Enough to catch the plated dish; with 100 a model starts naming the wrong tile. */
const MAX_FRAMES = 63;
const FRAMES_PER_SECOND = 2;
const FRAMES_AT_ONCE = 3;
/** Pixels all tiles share, so a model reads the sheet without shrinking it. */
const SHEET_AREA = 1_270_000;
/** Longest side of a frame on the way to the sheet, and of the recipe's image. */
const FRAME_SIDE = 480;
const PICTURE_SIDE = 1280;
const GAP = 6;
const BACKGROUND = "#0f172a";

/** Longest all the frames of one video may take together. */
const FRAMES_TIMEOUT_MS = 20_000;
const PICTURE_TIMEOUT_MS = 10_000;
const SELECTION_TIMEOUT_MS = 30_000;
/** Enough of a title or a caption to name the dish. */
const TEXT_LENGTH = 500;

const selectionSchema = z
  .object({
    reasoning: z.string().describe("One short sentence on why this tile shows the dish best."),
    tile: z.number().int().describe("The number of the best tile, as printed in its corner."),
  })
  .strict();

/** A picture on the sheet: a moment of the video, or the platform's thumbnail without a time. */
interface Tile {
  image: Buffer;
  time?: number;
}

/** Evenly spread seconds over the whole video, fewer for a short one. */
export function sampleTimes(duration: number): number[] {
  const count = Math.min(MAX_FRAMES, Math.ceil(duration * FRAMES_PER_SECOND));

  return Array.from({ length: count }, (_, i) => ((i + 0.5) * duration) / count);
}

/** The frame at `time`, no side longer than `side`, or null when ffmpeg can't read it. */
async function readFrame(
  videoPath: string,
  time: number,
  side: number,
  ffmpegPath: string,
  timeoutMs: number
): Promise<Buffer | null> {
  // Beside the video, where the scheduled cleanup finds what a stopped server left.
  const framePath = `${videoPath}-frame-${time.toFixed(2)}.jpg`;

  try {
    await runFfmpeg(
      ffmpegPath,
      [
        // One decoder thread: each holds its own frames, which adds up for a 4K video.
        ...["-threads", "1", "-ss", time.toFixed(2), "-i", videoPath],
        ...["-frames:v", "1", "-q:v", "2", "-vf"],
        `scale=min(${side}\\,iw):min(${side}\\,ih):force_original_aspect_ratio=decrease`,
        framePath,
      ],
      timeoutMs
    );

    // Past the last frame ffmpeg writes nothing and still exits with 0.
    return await fs.readFile(framePath);
  } catch (err) {
    log.debug({ err, time }, "Could not take a frame from the video");

    return null;
  } finally {
    await fs.rm(framePath, { force: true });
  }
}

/** Small frames at `times`, in that order, without the ones ffmpeg could not read. */
export async function extractFrames(
  videoPath: string,
  times: number[],
  ffmpegPath: string,
  ended: AbortSignal
): Promise<Required<Tile>[]> {
  const deadline = Date.now() + FRAMES_TIMEOUT_MS;
  const frames: Required<Tile>[] = [];
  // From the end, so a slow server that runs out of time still has the plating.
  const waiting = [...times];
  const work = async () => {
    for (let time = waiting.pop(); time !== undefined; time = waiting.pop()) {
      const timeLeft = deadline - Date.now();

      if (ended.aborted || timeLeft <= 0) return;

      const image = await readFrame(videoPath, time, FRAME_SIDE, ffmpegPath, timeLeft);

      if (image) frames.push({ image, time });
    }
  };

  await Promise.all(Array.from({ length: FRAMES_AT_ONCE }, work));

  return frames.sort((a, b) => a.time - b.time);
}

/** Digits as 3×5 dots, row by row: the Docker image has no fonts to write text with. */
const DIGITS = [
  ...["111101101101111", "010110010010111", "111001111100111", "111001111001111"],
  ...["101101111001001", "111100111001111", "111100111101111", "111001001001001"],
  ...["111101111101111", "111101111001111"],
];
const DOT = 3;

/** `number` in white on a black box, as SVG with its top left corner at `left`, `top`. */
function drawNumber(number: number, left: number, top: number): string {
  const digits = [...String(number)];
  const box = `<rect x="${left}" y="${top}" width="${(digits.length * 4 + 1) * DOT}" height="${7 * DOT}"/>`;
  const dots = digits.flatMap((digit, position) =>
    [...DIGITS[Number(digit)]!].map((dot, i) => {
      if (dot === "0") return "";

      const x = left + (1 + position * 4 + (i % 3)) * DOT;
      const y = top + (1 + Math.floor(i / 3)) * DOT;

      return `<rect x="${x}" y="${y}" width="${DOT}" height="${DOT}" fill="#fff"/>`;
    })
  );

  return box + dots.join("");
}

/** One picture with `tiles` numbered in reading order, and the ones on it: not an unreadable one. */
async function buildContactSheet(
  tiles: Tile[],
  ratio: number
): Promise<{ sheet: Buffer; shown: Tile[] }> {
  const columns = Math.ceil(Math.sqrt(tiles.length));
  const tileWidth = Math.round(Math.sqrt(SHEET_AREA * ratio) / columns);
  const tileHeight = Math.round(Math.sqrt(SHEET_AREA / ratio) / columns);
  const shown: Tile[] = [];
  const pictures: OverlayOptions[] = [];
  let numbers = "";

  for (const tile of tiles) {
    try {
      const input = await sharp(tile.image)
        .rotate()
        .resize(tileWidth, tileHeight, { fit: "contain", background: BACKGROUND })
        .jpeg({ quality: 90 })
        .toBuffer();
      const left = GAP + (shown.length % columns) * (tileWidth + GAP);
      const top = GAP + Math.floor(shown.length / columns) * (tileHeight + GAP);

      pictures.push({ input, left, top });
      shown.push(tile);
      numbers += drawNumber(shown.length, left, top);
    } catch (err) {
      log.debug({ err }, "Could not read a picture for the contact sheet");
    }
  }

  const width = GAP + columns * (tileWidth + GAP);
  const height = GAP + Math.ceil(shown.length / columns) * (tileHeight + GAP);
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${numbers}</svg>`;
  const sheet = await sharp({ create: { width, height, channels: 3, background: BACKGROUND } })
    .composite([...pictures, { input: Buffer.from(overlay) }])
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
 * The recipe's image: AI names a tile once `recipeRead` resolves, and that moment is cut out larger.
 * Never rejects: null keeps the platform's thumbnail, and without one a plating frame stands in.
 */
export async function selectThumbnail(
  downloading: Promise<{ filePath: string; duration: number | null } | null>,
  metadata: VideoMetadata,
  loadThumbnail: () => Promise<Buffer | null>,
  recipeRead: Promise<void>,
  ended: AbortSignal
): Promise<Buffer | null> {
  let standIn: () => Promise<Buffer | null> = async () => null;

  try {
    const file = await downloading;
    const duration = file?.duration || metadata.duration;

    if (!file || !duration || ended.aborted) return null;

    const ffmpegPath = getFfmpegPath();

    if (!ffmpegPath || (await getVideoConfig())?.selectThumbnail === false) return null;

    const cut = (time: number) =>
      readFrame(file.filePath, time, PICTURE_SIDE, ffmpegPath, PICTURE_TIMEOUT_MS);
    const thumbnail = await loadThumbnail();
    const frames = await extractFrames(file.filePath, sampleTimes(duration), ffmpegPath, ended);

    if (!frames[0]) return null;
    if (!thumbnail) standIn = () => cut(duration * 0.9);

    const { width, height } = await sharp(frames[0].image).metadata();
    const tiles = thumbnail ? [{ image: thumbnail }, ...frames] : frames;
    const { sheet, shown } = await buildContactSheet(tiles, width / height);

    // Some providers take one request at a time, so the recipe goes first.
    await Promise.race([recipeRead, once(ended, "abort")]);
    if (ended.aborted) return null;

    const picked = shown[(await askForTile(sheet, shown.length, metadata)) - 1];

    if (!picked) return await standIn();

    return picked.time === undefined ? picked.image : ((await cut(picked.time)) ?? standIn());
  } catch (err) {
    log.warn({ err }, "Could not pick the recipe's image from the video");

    return standIn();
  }
}
