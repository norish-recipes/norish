/** The audio transcription is given, from a video or a spoken clip: 64 kbps MP3 (#439). */
import { rm } from "node:fs/promises";

import { getFfmpegPath } from "./ffmpeg";
import { runFfmpeg } from "./storage";

export const TRANSCRIPTION_AUDIO_FORMAT = "mp3";
export const TRANSCRIPTION_AUDIO_QUALITY = "64K";

/** Writes the audio of `input` to `output` as transcription takes it, leaving nothing on failure. */
export async function writeTranscriptionAudio(
  input: string,
  output: string,
  timeoutMs: number,
  { inputArgs = [] as string[], outputArgs = [] as string[] } = {}
): Promise<void> {
  const ffmpegPath = getFfmpegPath();

  if (!ffmpegPath) throw new Error("ffmpeg not found, cannot take the audio");

  try {
    await runFfmpeg(
      ffmpegPath,
      [
        ...inputArgs,
        "-i",
        input,
        "-vn",
        ...outputArgs,
        "-b:a",
        TRANSCRIPTION_AUDIO_QUALITY,
        output,
      ],
      timeoutMs
    );
  } catch (error) {
    await rm(output, { force: true });

    throw error;
  }
}
