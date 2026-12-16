import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Browser, BrowserType } from "@playwright/test";

import { hydratingBrowser } from "./hydration";

const WIDTH = 320;
const HEIGHT = 240;
const FPS = 4;
/** Pixels per bar module: 95 modules and quiet zones fit the frame's width. */
const MODULE = 2;

const L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const G = L.map((code) =>
  [...code]
    .reverse()
    .map((bit) => (bit === "1" ? "0" : "1"))
    .join("")
);
const R = L.map((code) => [...code].map((bit) => (bit === "1" ? "0" : "1")).join(""));
/** The first digit's parity, as L and G, for the left six. */
const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** An EAN-13's 95 modules, 1 for a bar. */
function eanModules(code: string): string {
  const digits = [...code].map(Number);
  const parity = PARITY[digits[0]!]!;
  const left = digits
    .slice(1, 7)
    .map((digit, i) => (parity[i] === "L" ? L : G)[digit])
    .join("");
  const right = digits
    .slice(7)
    .map((digit) => R[digit])
    .join("");

  return `101${left}01010${right}101`;
}

/** Where a shown code's bars lie, as shares of the camera's picture. */
export const CODE_SHARE = {
  x: (WIDTH - 95 * MODULE) / 2 / WIDTH,
  y: 1 / 4,
  width: (95 * MODULE) / WIDTH,
  height: 1 / 2,
};

/** One YUV 4:2:0 frame: white, with the code's bars across the middle where one is shown. */
function frame(code: string | null): Buffer {
  const luma = Buffer.alloc(WIDTH * HEIGHT, 235);

  if (code) {
    const modules = eanModules(code);
    const start = Math.floor((WIDTH - modules.length * MODULE) / 2);

    for (let y = HEIGHT / 4; y < (HEIGHT * 3) / 4; y++) {
      for (let m = 0; m < modules.length; m++) {
        if (modules[m] === "1")
          luma.fill(16, y * WIDTH + start + m * MODULE, y * WIDTH + start + (m + 1) * MODULE);
      }
    }
  }

  return Buffer.concat([Buffer.from("FRAME\n"), luma, Buffer.alloc((WIDTH * HEIGHT) / 2, 128)]);
}

/**
 * A small y4m recording for Chromium's fake camera, which loops it: each step shows a code (or
 * nothing) for its seconds. Generated, not committed: ~115 KB a frame at four frames a second.
 */
export function barcodeRecording(
  steps: ReadonlyArray<{ code: string | null; seconds: number }>
): string {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "norish-barcode-")), "camera.y4m");
  const frames = steps.flatMap(({ code, seconds }) =>
    Array.from({ length: Math.round(seconds * FPS) }, () => frame(code))
  );

  writeFileSync(
    file,
    Buffer.concat([
      Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F${FPS}:1 Ip A1:1 C420jpeg\n`),
      ...frames,
    ])
  );

  return file;
}

/** Chromium with a fake camera that plays `recording`, its permission granted. */
export async function cameraBrowser(
  browserType: BrowserType,
  recording: string,
  args: string[] = []
): Promise<Browser> {
  return hydratingBrowser(
    await browserType.launch({
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-video-capture=${recording}`,
        ...args,
      ],
    })
  );
}
