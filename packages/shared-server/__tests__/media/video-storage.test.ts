// @vitest-environment node
/**
 * saveVideoBytes decides the stored extension from the magic bytes and refuses
 * what it cannot identify, instead of writing arbitrary bytes as ".mp4".
 */
import { mkdtempSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const uploadsDir = mkdtempSync(path.join(os.tmpdir(), "video-storage-test-"));

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: {
    UPLOADS_DIR: uploadsDir,
    MAX_VIDEO_FILE_SIZE: 10 * 1024 * 1024,
  },
}));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getMaxVideoFileSize: async () => 10 * 1024 * 1024,
  getPageRenderersConfig: async () => ({}),
}));

const { saveVideoBytes } = await import("@norish/shared-server/media/storage");

const RECIPE = "0c7fcd0e-4f1a-4f5f-9a5e-92b1a54d21aa";

/** Minimal ftyp box: size, "ftyp", brand "isom", padding. */
const MP4_BYTES = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from("ftypisom", "ascii"),
  Buffer.alloc(16),
]);

/** EBML header (WebM/MKV). */
const WEBM_BYTES = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(32)]);

/** Bytes no video signature matches. */
const UNSNIFFABLE = Buffer.from("this is not a video file at all, just text bytes");

describe("saveVideoBytes", () => {
  it("derives .mp4 from magic bytes when no extension is given", async () => {
    const saved = await saveVideoBytes(MP4_BYTES, RECIPE);

    expect(saved.video).toMatch(/^\/recipes\/.+\/video-\d+\.mp4$/);
    await expect(fs.access(path.join(uploadsDir, saved.video))).resolves.toBeUndefined();
  });

  it("derives .webm from magic bytes", async () => {
    const saved = await saveVideoBytes(WEBM_BYTES, RECIPE);

    expect(saved.video).toMatch(/\.webm$/);
  });

  it("refuses bytes it cannot identify when no extension is given", async () => {
    await expect(saveVideoBytes(UNSNIFFABLE, RECIPE)).rejects.toThrow("Unrecognized video format");
  });

  it("refuses bytes it cannot identify even with a non-allowlisted extension", async () => {
    await expect(saveVideoBytes(UNSNIFFABLE, RECIPE, ".avi")).rejects.toThrow(
      "Unrecognized video format"
    );
  });

  it("keeps the allowlisted filename extension fallback", async () => {
    const saved = await saveVideoBytes(UNSNIFFABLE, RECIPE, ".mp4");

    expect(saved.video).toMatch(/\.mp4$/);
  });
});
