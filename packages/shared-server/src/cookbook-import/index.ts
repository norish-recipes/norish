import type { CookbookImportPreview } from "@norish/shared/contracts";

import { DRMProtectedCookbookError, parseEpubBuffer } from "./epub";
import { parsePdfBuffer } from "./pdf";
import {
  cleanupExpiredCookbookSessions,
  deleteCookbookSession,
  loadCookbookSession,
  readCookbookMediaBytes,
  readCookbookSectionText,
  stageCookbookSession,
} from "./session";

export {
  cleanupExpiredCookbookSessions,
  deleteCookbookSession,
  DRMProtectedCookbookError,
  loadCookbookSession,
  parseEpubBuffer,
  parsePdfBuffer,
  readCookbookMediaBytes,
  readCookbookSectionText,
};
export type { StagedCookbookMeta } from "./types";

export const MAX_COOKBOOK_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * Phase 1 entry point: parse an uploaded EPUB or PDF buffer and stage its
 * unpacked sections and photos for user preview & selective import.
 */
export async function parseCookbookUpload(
  buffer: Buffer,
  fileName: string,
  userId: string
): Promise<CookbookImportPreview> {
  if (buffer.byteLength > MAX_COOKBOOK_UPLOAD_BYTES) {
    throw new Error("Cookbook file exceeds the 100 MB upload limit.");
  }

  const lower = fileName.toLowerCase();

  if (lower.endsWith(".epub")) {
    const parsed = await parseEpubBuffer(buffer, fileName);

    return stageCookbookSession(parsed, fileName, userId);
  }

  if (lower.endsWith(".pdf")) {
    const parsed = await parsePdfBuffer(buffer, fileName);

    return stageCookbookSession(parsed, fileName, userId);
  }

  throw new Error("Unsupported file type. Please upload an .epub or .pdf cookbook.");
}
