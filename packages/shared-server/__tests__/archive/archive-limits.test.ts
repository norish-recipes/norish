// @vitest-environment node
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { ArchiveLimitError, loadArchive } from "@norish/shared-server/archive/limits";

const MB = 1024 * 1024;
const limits = { maxEntries: 100, maxBytes: MB, maxPieceBytes: 10 * MB };
const pieceLimits = { maxEntries: 100, maxBytes: 1024 * MB, maxPieceBytes: MB };
const zeros = (size: number) => Buffer.alloc(size);
const build = (fill: (zip: JSZip) => void) => {
  const zip = new JSZip();

  fill(zip);

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
};

describe("loadArchive", () => {
  afterEach(() => vi.restoreAllMocks());

  const countReads = () => {
    const load = JSZip.loadAsync.bind(JSZip);
    const reads = { bytes: 0 };

    vi.spyOn(JSZip, "loadAsync").mockImplementation(async (data) => {
      const loaded = await load(data);

      for (const entry of Object.values(loaded.files)) {
        const nodeStream = entry.nodeStream.bind(entry);

        entry.nodeStream = ((type: "nodebuffer") => {
          const stream = nodeStream(type);

          stream.on("data", (chunk: Buffer) => (reads.bytes += chunk.length));

          return stream;
        }) as typeof entry.nodeStream;
      }

      return loaded;
    });

    return reads;
  };

  it("refuses a nested zip over the per-piece cap without reading it all", async () => {
    const bytes = await build((zip) => zip.file("a.zip", zeros(50 * MB)));
    const reads = countReads();

    await expect(loadArchive(bytes, pieceLimits)).rejects.toBeInstanceOf(ArchiveLimitError);
    expect(reads.bytes).toBeLessThan(8 * MB);
  });

  it("refuses a Paprika gzip over the per-piece cap", async () => {
    const bytes = await build((zip) => zip.file("a.paprikarecipe", gzipSync(zeros(3 * MB))));

    await expect(loadArchive(bytes, pieceLimits)).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it("refuses a plain entry over the per-piece cap without inflating it all", async () => {
    const bytes = await build((zip) => zip.file("recipe.json", zeros(50 * MB)));
    const reads = countReads();

    await expect(loadArchive(bytes, pieceLimits)).rejects.toBeInstanceOf(ArchiveLimitError);
    expect(reads.bytes).toBeLessThan(8 * MB);
  });

  it("opens nested zips one level deep only", async () => {
    const c = await build((zip) => zip.file("data.bin", zeros(1024)));
    const b = await build((zip) => zip.file("c.zip", c));
    const a = await build((zip) => zip.file("b.zip", b));
    const bytes = await build((zip) => zip.file("a.zip", a));
    const load = vi.spyOn(JSZip, "loadAsync");

    await expect(loadArchive(bytes, limits)).resolves.toBeDefined();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("counts a zip inside a nested zip against the byte total", async () => {
    const c = await build((zip) => zip.file("data.bin", randomBytes(4096)));
    const b = await build((zip) => zip.file("c.zip", c));
    const a = await build((zip) => zip.file("b.zip", b));
    const bytes = await build((zip) => zip.file("a.zip", a));
    const total = a.length + b.length;
    const budget = { maxEntries: 100, maxPieceBytes: 10 * MB };

    await expect(loadArchive(bytes, { ...budget, maxBytes: total })).resolves.toBeDefined();
    await expect(loadArchive(bytes, { ...budget, maxBytes: total - 1 })).rejects.toBeInstanceOf(
      ArchiveLimitError
    );
  });

  it("does not count folders as entries", async () => {
    const bytes = await build((zip) => {
      for (let i = 0; i < 60; i++) zip.folder(`dir${i}`)?.file("r.txt", "");
    });

    await expect(loadArchive(bytes, { ...limits, maxEntries: 70 })).resolves.toBeDefined();
  });

  it("loads a normal archive with a nested zip", async () => {
    const inner = await build((zip) => zip.file("recipe.json", "{}"));
    const bytes = await build((zip) => zip.file("one.zip", inner));
    const zip = await loadArchive(bytes, limits);

    expect(zip.file("one.zip")).not.toBeNull();
  });

  it("defaults to the ARCHIVE_MAX_FILES and ARCHIVE_MAX_UNPACKED_BYTES limits", async () => {
    const { ARCHIVE_MAX_FILES, ARCHIVE_MAX_UNPACKED_BYTES } = SERVER_CONFIG;
    const bytes = await build((zip) => {
      for (let i = 0; i < 5; i++) zip.file(`${i}.txt`, "ab");
    });

    try {
      SERVER_CONFIG.ARCHIVE_MAX_FILES = 4;
      await expect(loadArchive(bytes)).rejects.toBeInstanceOf(ArchiveLimitError);
      SERVER_CONFIG.ARCHIVE_MAX_FILES = 5;
      SERVER_CONFIG.ARCHIVE_MAX_UNPACKED_BYTES = 9;
      await expect(loadArchive(bytes)).rejects.toBeInstanceOf(ArchiveLimitError);
      SERVER_CONFIG.ARCHIVE_MAX_UNPACKED_BYTES = 10;
      await expect(loadArchive(bytes)).resolves.toBeDefined();
    } finally {
      Object.assign(SERVER_CONFIG, { ARCHIVE_MAX_FILES, ARCHIVE_MAX_UNPACKED_BYTES });
    }
  });

  it("counts inflated bytes when the header lies about the size", async () => {
    const bytes = await build((zip) => zip.file("bomb.bin", zeros(3 * MB)));

    // Local header holds the size at 22, the central directory entry at 24.
    for (let i = 0; i < bytes.length - 28; i++) {
      if (bytes.readUInt32LE(i) === 0x04034b50) bytes.writeUInt32LE(10, i + 22);
      if (bytes.readUInt32LE(i) === 0x02014b50) bytes.writeUInt32LE(10, i + 24);
    }

    await expect(loadArchive(bytes, limits)).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it("shares one budget with nested zips", async () => {
    const half = await build((zip) => zip.file("data.bin", zeros(600 * 1024)));
    const bytes = await build((zip) => {
      zip.file("a.zip", half);
      zip.file("b.zip", half);
    });

    await expect(loadArchive(await half, limits)).resolves.toBeDefined();
    await expect(loadArchive(bytes, limits)).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it("refuses a Paprika gzip bomb", async () => {
    const bytes = await build((zip) => zip.file("a.paprikarecipe", gzipSync(zeros(3 * MB))));

    await expect(loadArchive(bytes, limits)).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it("leaves a malformed Paprika gzip to its own parse error", async () => {
    const bytes = await build((zip) => zip.file("a.paprikarecipe", "not gzip"));

    await expect(loadArchive(bytes, limits)).resolves.toBeDefined();
  });
});
