import { createGunzip } from "zlib";
import JSZip from "jszip";

export const ARCHIVE_MAX_ENTRIES = 10_000;
export const ARCHIVE_MAX_BYTES = 2 * 1024 * 1024 * 1024;
/** The most the import holds in memory as one piece: a nested archive or a gunzipped recipe. */
export const ARCHIVE_MAX_PIECE_BYTES = 100 * 1024 * 1024;

export type ArchiveLimits = { maxEntries: number; maxBytes: number; maxPieceBytes: number };

const DEFAULT_LIMITS: ArchiveLimits = {
  maxEntries: ARCHIVE_MAX_ENTRIES,
  maxBytes: ARCHIVE_MAX_BYTES,
  maxPieceBytes: ARCHIVE_MAX_PIECE_BYTES,
};

/** An archive passed its entry or decompressed-size limit. */
export class ArchiveLimitError extends Error {
  constructor() {
    super("Archive is too large to import");
    this.name = "ArchiveLimitError";
  }
}

/** One budget for an archive and every zip nested inside it. */
class Budget {
  private entries = 0;
  private bytes = 0;

  constructor(private readonly limits: ArchiveLimits) {}

  get maxPieceBytes() {
    return this.limits.maxPieceBytes;
  }

  addEntries(count: number) {
    this.entries += count;
    if (this.entries > this.limits.maxEntries) throw new ArchiveLimitError();
  }

  addBytes(count: number) {
    this.bytes += count;
    if (this.bytes > this.limits.maxBytes) throw new ArchiveLimitError();
  }
}

/** Inflates an entry chunk by chunk, so the real size is counted, never the header's. */
function inflate(entry: JSZip.JSZipObject, onChunk: (chunk: Buffer) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = entry.nodeStream("nodebuffer");

    stream.on("data", (chunk: Buffer) => {
      try {
        onChunk(chunk);
      } catch (error) {
        stream.pause();
        reject(error);
      }
    });
    stream.on("error", reject);
    stream.on("end", resolve);
  });
}

function countEntry(entry: JSZip.JSZipObject, budget: Budget) {
  return inflate(entry, (chunk) => budget.addBytes(chunk.length));
}

/** Reads an entry the parser needs whole; past the per-piece cap it is refused mid-stream. */
async function readPiece(entry: JSZip.JSZipObject, budget: Budget): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;

  await inflate(entry, (chunk) => {
    budget.addBytes(chunk.length);
    size += chunk.length;
    if (size > budget.maxPieceBytes) throw new ArchiveLimitError();
    chunks.push(chunk);
  });

  return Buffer.concat(chunks);
}

/** Counts a gunzip's output as it streams. A bad gzip is that recipe's own parse error. */
function countGunzip(content: Buffer, budget: Budget): Promise<void> {
  return new Promise((resolve, reject) => {
    const gunzip = createGunzip();
    let size = 0;

    gunzip.on("data", (chunk: Buffer) => {
      try {
        budget.addBytes(chunk.length);
        size += chunk.length;
        if (size > budget.maxPieceBytes) throw new ArchiveLimitError();
      } catch (error) {
        gunzip.destroy();
        reject(error);
      }
    });
    gunzip.on("error", () => resolve());
    gunzip.on("end", resolve);
    gunzip.end(content);
  });
}

async function walk(bytes: Buffer, budget: Budget): Promise<JSZip> {
  const zip = await JSZip.loadAsync(bytes);
  const files = Object.values(zip.files).filter((entry) => !entry.dir);

  budget.addEntries(files.length);

  for (const entry of files) {
    if (/\.zip$/i.test(entry.name)) {
      await walk(await readPiece(entry, budget), budget);
    } else if (/\.paprikarecipe$/i.test(entry.name)) {
      await countGunzip(await readPiece(entry, budget), budget);
    } else {
      await countEntry(entry, budget);
    }
  }

  return zip;
}

/**
 * Opens an archive for import, inflating every entry (and nested zip or Paprika
 * gzip) once against one budget, so a limit is hit before anything is written.
 */
export function loadArchive(bytes: Buffer, limits: ArchiveLimits = DEFAULT_LIMITS): Promise<JSZip> {
  return walk(bytes, new Budget(limits));
}
