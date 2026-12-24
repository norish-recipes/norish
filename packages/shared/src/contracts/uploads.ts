/**
 * Allowed image MIME types for uploads (recipes, avatars, etc.)
 */
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** What an Ingredient Icon is made from: the pictures a recipe takes, and an iPhone's. */
export const ICON_PICTURE_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  "image/heic",
  "image/heif",
] as const;

/**
 * Set for efficient MIME type lookup
 */
export const ALLOWED_IMAGE_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);

/**
 * Map of MIME type to file extension (for avatar uploads that need extension)
 */
export const IMAGE_MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/** The answer code for an archive over the import limits. */
export const ARCHIVE_LIMIT_CODE = "ARCHIVE_LIMIT";

/**
 * Error that occurred during archive import for a specific file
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
] as const;

export type AllowedOcrMimeType = (typeof ALLOWED_OCR_MIME_TYPES)[number];

export const ALLOWED_OCR_MIME_SET = new Set<string>(ALLOWED_OCR_MIME_TYPES);

export const MAX_OCR_FILES = 10;
/** One spoken phrase, cut at a pause, with room: what `speech.hear` takes. */
export const SPOKEN_CLIP_MAX_SECONDS = 30;
export const SPOKEN_CLIP_MAX_BYTES = 2 * 1024 * 1024;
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
