/** A member's spoken phrase: the foods its text names, and a clip of it as text. */
import { randomUUID } from "node:crypto";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { SPOKEN_CLIP_MAX_SECONDS } from "@norish/shared/contracts/uploads";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";

import { languageOf, languageSection } from "../ai/prompts/sections";
import { EmptyTranscriptError } from "../ai/runtime/errors";
import { generateStructured, transcribe } from "../ai/runtime/runtime";
import { getFfmpegPath } from "../media/ffmpeg";
import {
  TRANSCRIPTION_AUDIO_FORMAT,
  TRANSCRIPTION_AUDIO_QUALITY,
  writeTranscriptionAudio,
} from "../media/transcription-audio";

const MAX_FOODS = 50;

const foodsSchema = z.object({ foods: z.array(z.string()) }).strict();

/** A transcript of nothing but what a provider writes for a sound: "[BLANK_AUDIO]", "(silence)". */
const ONLY_MARKERS = /^(?:\s|\[[^\]]*\]|\([^)]*\))*$/;

/**
 * The foods named in `phrase`, each in the words said. Amounts and dates are the app's to read
 * (`checkSpokenFoods`). Throws whatever the runtime throws.
 */
export async function readSpokenFoods(phrase: string, locale: string): Promise<string[]> {
  const { foods } = await generateStructured({
    prompt: "spoken-foods",
    schema: foodsSchema,
    sections: [languageSection(languageOf(locale)), `THEY SAID: ${phrase}`],
    unlogged: true,
  });

  return foods
    .map((food) => food.trim())
    .filter((food) => food && food.length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH)
    .slice(0, MAX_FOODS);
}

/** Bytes a second at `TRANSCRIPTION_AUDIO_QUALITY`, which is constant: the size says the length. */
const AUDIO_BYTES_PER_SECOND = (Number.parseInt(TRANSCRIPTION_AUDIO_QUALITY, 10) * 1000) / 8;

/** `demuxer` is ffmpeg's name for the clip's container, so nothing in the bytes picks another. */
export interface SpokenClip {
  data: Buffer;
  demuxer: "matroska" | "mov" | "ogg";
}

/** A clip that could not be converted, or that runs longer than one phrase. */
export class SpokenClipError extends Error {
  constructor(readonly reason: "too-long" | "unreadable") {
    super(reason === "too-long" ? "The clip is too long" : "The clip could not be read");
    this.name = "SpokenClipError";
  }
}

/** The words of one clip, empty where none were heard. Its files are gone when it returns. */
export async function hearClip({ data, demuxer }: SpokenClip, locale: string): Promise<string> {
  // The scheduled cleanup sweeps this folder's files, should the process die before `finally`.
  const folder = join(SERVER_CONFIG.UPLOADS_DIR, "video-temp");
  const clip = join(folder, `clip-${randomUUID()}`);
  const audio = `${clip}.${TRANSCRIPTION_AUDIO_FORMAT}`;

  try {
    await mkdir(folder, { recursive: true });
    await writeFile(clip, data);
    try {
      // One second past the cap is enough to tell, and bounds the work.
      await writeTranscriptionAudio(clip, audio, SPOKEN_CLIP_MAX_SECONDS * 1000, {
        inputArgs: ["-f", demuxer],
        outputArgs: ["-t", String(SPOKEN_CLIP_MAX_SECONDS + 1)],
      });
    } catch (error) {
      // A server without ffmpeg is not the clip's fault.
      if (!getFfmpegPath()) throw error;
      throw new SpokenClipError("unreadable");
    }

    if ((await stat(audio)).size > (SPOKEN_CLIP_MAX_SECONDS + 0.5) * AUDIO_BYTES_PER_SECOND) {
      throw new SpokenClipError("too-long");
    }

    const transcript = await transcribe(audio, locale, true);

    return ONLY_MARKERS.test(transcript) ? "" : transcript;
  } catch (error) {
    if (error instanceof EmptyTranscriptError) return "";
    throw error;
  } finally {
    await Promise.all([clip, audio].map((file) => rm(file, { force: true })));
  }
}
