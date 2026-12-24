/** A member's spoken phrase: the foods its text names, and a clip of it as text. */
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

import { SPOKEN_CLIP_MAX_SECONDS } from "@norish/shared/contracts/uploads";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";

import { EmptyTranscriptError } from "../ai/runtime/errors";
import { generateStructured, transcribe } from "../ai/runtime/runtime";
import { getFfmpegPath } from "../media/ffmpeg";
import { runFfmpeg } from "../media/storage";
import {
  TRANSCRIPTION_AUDIO_FORMAT,
  TRANSCRIPTION_AUDIO_QUALITY,
} from "../media/transcription-audio";

const MAX_FOODS = 50;

const foodsSchema = z.object({ foods: z.array(z.string()) }).strict();

/**
 * The foods named in `phrase`, each in the words said. Amounts and dates are the app's to read
 * (`checkSpokenFoods`). Throws whatever the runtime throws.
 */
export async function readSpokenFoods(phrase: string, locale: string): Promise<string[]> {
  const language = new Intl.DisplayNames(["en"], { type: "language" }).of(locale.split("-")[0]!);
  const { foods } = await generateStructured({
    prompt: "spoken-foods",
    schema: foodsSchema,
    sections: [`LANGUAGE: ${language}`, `THEY SAID: ${phrase}`],
    unlogged: true,
  });

  return foods
    .map((food) => food.trim())
    .filter((food) => food && food.length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH)
    .slice(0, MAX_FOODS);
}

/** Bytes a second at `TRANSCRIPTION_AUDIO_QUALITY`, which is constant: the size says the length. */
const AUDIO_BYTES_PER_SECOND = 8000;

/** `demuxer` is ffmpeg's name for the clip's container, so nothing in the bytes picks another. */
export interface SpokenClip {
  data: Buffer;
  demuxer: "matroska" | "mov" | "ogg";
}

/** A clip that could not be converted, or that runs longer than one phrase. */
export class SpokenClipError extends Error {
  constructor(readonly tooLong: boolean) {
    super(tooLong ? "The clip is too long" : "The clip could not be read");
    this.name = "SpokenClipError";
  }
}

/** The words of one clip, empty where none were heard. Its files are gone when it returns. */
export async function hearClip({ data, demuxer }: SpokenClip, locale: string): Promise<string> {
  const ffmpegPath = getFfmpegPath();

  if (!ffmpegPath) throw new Error("ffmpeg not found, cannot read the clip");

  const folder = await mkdtemp(join(tmpdir(), "norish-clip-"));

  try {
    const clip = join(folder, "clip");
    const audio = join(folder, `audio.${TRANSCRIPTION_AUDIO_FORMAT}`);

    await writeFile(clip, data);
    try {
      // One second past the cap is enough to tell, and bounds the work.
      await runFfmpeg(
        ffmpegPath,
        ["-f", demuxer, "-i", clip, "-vn", "-t", String(SPOKEN_CLIP_MAX_SECONDS + 1)].concat([
          "-b:a",
          TRANSCRIPTION_AUDIO_QUALITY,
          audio,
        ]),
        SPOKEN_CLIP_MAX_SECONDS * 1000
      );
    } catch {
      throw new SpokenClipError(false);
    }

    if ((await stat(audio)).size > (SPOKEN_CLIP_MAX_SECONDS + 0.5) * AUDIO_BYTES_PER_SECOND) {
      throw new SpokenClipError(true);
    }

    return await transcribe(audio, locale, true);
  } catch (error) {
    if (error instanceof EmptyTranscriptError) return "";
    throw error;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
