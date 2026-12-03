import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

const { testConfig } = vi.hoisted(() => ({ testConfig: { UPLOADS_DIR: "" } }));

vi.mock("@norish/config/env-config-server", () => ({ SERVER_CONFIG: testConfig }));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getMaxVideoFileSize: async () => 100 * 1024 * 1024,
  getVideoConfig: async () => ({ normalizationMode: "original" }),
}));

it("stores the exact downloaded video bytes in original mode", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "norish-original-video-"));
  testConfig.UPLOADS_DIR = path.join(directory, "uploads");

  try {
    const { convertToMp4, saveVideoFile } = await import("@norish/shared-server/media/storage");
    const original = await fs.readFile(
      new URL("../../../../apps/web/__tests__/e2e/ai/fixtures/portrait-clip.mp4", import.meta.url)
    );
    const downloaded = path.join(directory, "download.mp4");
    await fs.writeFile(downloaded, original);

    const prepared = await convertToMp4(downloaded, "/usr/bin/ffmpeg");
    const saved = await saveVideoFile(prepared.filePath, "test-recipe");

    expect(prepared.method).toBe("original");
    expect(await fs.readFile(path.join(testConfig.UPLOADS_DIR, saved.video))).toEqual(original);
    expect(await fs.readFile(downloaded)).toEqual(original);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
