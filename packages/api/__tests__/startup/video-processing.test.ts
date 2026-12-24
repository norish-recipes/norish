// @vitest-environment node
/** A spoken clip a killed process left in `video-temp` goes at the next boot, video imports on or off. */
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { initializeVideoProcessing } from "@norish/api/startup/video-processing";
import { SERVER_CONFIG } from "@norish/config/env-config-server";

const ensureYtDlpBinary = vi.hoisted(() => vi.fn());

vi.mock("@norish/api/video/yt-dlp", () => ({ ensureYtDlpBinary }));

const before = { ...SERVER_CONFIG };
let folder = "";

beforeEach(() => {
  const uploads = mkdtempSync(join(tmpdir(), "norish-boot-sweep-"));

  folder = join(uploads, "video-temp");
  mkdirSync(folder);
  writeFileSync(join(folder, "clip-old"), "sound");
  utimesSync(join(folder, "clip-old"), 0, 0);
  Object.assign(SERVER_CONFIG, { UPLOADS_DIR: uploads });
});

afterEach(() => {
  rmSync(SERVER_CONFIG.UPLOADS_DIR, { recursive: true });
  Object.assign(SERVER_CONFIG, before);
  ensureYtDlpBinary.mockClear();
});

it.each([false, true])("sweeps old files at boot with video imports %s", async (enabled) => {
  Object.assign(SERVER_CONFIG, { VIDEO_PARSING_ENABLED: enabled });
  await initializeVideoProcessing();

  expect(readdirSync(folder)).toEqual([]);
  expect(ensureYtDlpBinary).toHaveBeenCalledTimes(enabled ? 1 : 0);
});
