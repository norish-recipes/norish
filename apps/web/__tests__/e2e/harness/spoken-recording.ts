import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const RATE = 48_000;

/** A voice at 140 Hz with its overtones, in syllables: a steady tone would be filtered as noise. */
const voice = (at: number) =>
  [1, 2, 3, 4, 5, 6].reduce((sum, n) => sum + Math.sin(2 * Math.PI * 140 * n * at) / n, 0) *
  0.25 *
  (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * at));

/**
 * A small WAV for Chromium's fake microphone, which loops it: each step speaks or is silent for
 * its seconds. Only its pauses matter, as the fake provider says what was heard.
 */
export function spokenRecording(
  steps: ReadonlyArray<{ speaks: boolean; seconds: number }>
): string {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "norish-spoken-")), "microphone.wav");
  const samples = steps.flatMap(({ speaks, seconds }) =>
    Array.from({ length: Math.round(seconds * RATE) }, (_, k) =>
      speaks ? Math.round(voice(k / RATE) * 32_767) : 0
    )
  );
  const data = Buffer.from(Int16Array.from(samples).buffer);
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([header, data]));

  return file;
}
