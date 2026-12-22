/**
 * Allowed image MIME types for uploads (recipes, avatars, etc.)
 */
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** What an Ingredient Icon is made from: the same mobile & web image formats. */
export const ICON_PICTURE_MIME_TYPES = ALLOWED_IMAGE_MIME_TYPES;

/**
 * Set for efficient MIME type lookup
 */
export const ALLOWED_IMAGE_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);

const EXTENSION_TO_IMAGE_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

/** HTML `<input accept>` value that includes extension fallbacks for HEIC/HEIF. */
export const ALLOWED_IMAGE_ACCEPT = [...ALLOWED_IMAGE_MIME_TYPES, ".heic", ".heif"].join(",");

/**
 * Check whether an uploaded or picked file matches an allowed image MIME set,
 * falling back to its filename extension when the browser reports an empty or
 * generic MIME type (common for `.heic`/`.heif` on desktop browsers).
 */
export function isAcceptedImageMimeOrExt(
  file: { type?: string | null; name?: string | null },
  allowedMimes: ReadonlySet<string> = ALLOWED_IMAGE_MIME_SET
): boolean {
  const mime = file.type?.trim().toLowerCase() ?? "";

  if (mime && allowedMimes.has(mime)) return true;

  if ((!mime || mime === "application/octet-stream") && file.name) {
    const dot = file.name.lastIndexOf(".");

    if (dot !== -1) {
      const ext = file.name.slice(dot).toLowerCase();
      const mappedMime = EXTENSION_TO_IMAGE_MIME[ext];

      return mappedMime !== undefined && allowedMimes.has(mappedMime);
    }
  }

  return false;
}

/**
 * Map of MIME type to file extension
 */
export const IMAGE_MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
};

/** The answer code for an archive over the import limits. */
export const ARCHIVE_LIMIT_CODE = "ARCHIVE_LIMIT";

/**
 * Error that occurred during archive import (Mela/Mealie/Tandoor) for a specific file
 */
export type ArchiveImportError = {
  file: string;
  error: string;
};

/**
 * Something an imported recipe lost on the way in — a cuisine name this
 * instance's vocabulary does not know, say. The recipe itself landed; the
 * note says what did not come with it.
 */
export type ArchiveImportNote = {
  file: string;
  note: string;
};

/**
 * Progress update for archive import
 * Recipe data is sent separately via recipeBatchCreated event
 */
export type ArchiveProgressPayload = {
  current: number;
  total: number;
  imported: number;
  errors: ArchiveImportError[];
};

/**
 * Completion event for archive import (user-scoped)
 */
export type ArchiveCompletedPayload = {
  imported: number;
  notes: ArchiveImportNote[];
  errors: ArchiveImportError[];
};

/**
 * Allowed MIME types for OCR/image recipe import
 */
export const ALLOWED_OCR_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
] as const;

export type AllowedOcrMimeType = (typeof ALLOWED_OCR_MIME_TYPES)[number];

export const ALLOWED_OCR_MIME_SET = new Set<string>(ALLOWED_OCR_MIME_TYPES);

export const MAX_OCR_FILES = 10;
export const MAX_RECIPE_PASTE_CHARS = 100_000;

/**
 * Allowed video MIME types for uploads
 */
export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
] as const;

export type AllowedVideoMimeType = (typeof ALLOWED_VIDEO_MIME_TYPES)[number];

/**
 * Set for efficient video MIME type lookup
 */
export const ALLOWED_VIDEO_MIME_SET = new Set<string>(ALLOWED_VIDEO_MIME_TYPES);

/**
 * Map of video MIME type to file extension
 */
export const VIDEO_MIME_TO_EXTENSION: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
};
