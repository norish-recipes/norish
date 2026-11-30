import { promisify } from "util";
import { gunzip } from "zlib";
import JSZip from "jszip";

const gunzipAsync = promisify(gunzip);

export const ARCHIVE_MAX_ENTRIES = 10_000;
export const ARCHIVE_MAX_BYTES = 2 * 1024 * 1024 * 1024;

export type ArchiveLimits = { maxEntries: number; maxBytes: number };

const DEFAULT_LIMITS: ArchiveLimits = {
  maxEntries: ARCHIVE_MAX_ENTRIES,
  maxBytes: ARCHIVE_MAX_BYTES,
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

  get remainingBytes() {
    return this.limits.maxBytes - this.bytes;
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
function inflateCounted(
  entry: JSZip.JSZipObject,
  budget: Budget,
  keep: boolean
): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const kept: Buffer[] = [];
    const stream = entry.nodeStream("nodebuffer");

    stream.on("data", (chunk: Buffer) => {
      try {
        budget.addBytes(chunk.length);
      } catch (error) {
        stream.pause();
        reject(error);

        return;
      }
      if (keep) kept.push(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve(keep ? Buffer.concat(kept) : null));
  });
}

async function walk(bytes: Buffer, budget: Budget): Promise<JSZip> {
  const zip = await JSZip.loadAsync(bytes);

  budget.addEntries(Object.keys(zip.files).length);

  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;

    const isZip = /\.zip$/i.test(entry.name);
    const isPaprika = /\.paprikarecipe$/i.test(entry.name);
    const content = await inflateCounted(entry, budget, isZip || isPaprika);

    if (content && isZip) await walk(content, budget);
    if (content && isPaprika) {
      try {
        budget.addBytes(
          (await gunzipAsync(content, { maxOutputLength: budget.remainingBytes })).length
        );
      } catch (error) {
        if (
          error instanceof ArchiveLimitError ||
          (error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE"
        ) {
          throw new ArchiveLimitError();
        }
        // A bad gzip is that recipe's own parse error, reported when it is read.
      }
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
