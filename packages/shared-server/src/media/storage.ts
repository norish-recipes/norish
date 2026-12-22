import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { v5 as uuidv5 } from "uuid";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import {
  getMaxVideoFileSize,
  getPageRenderersConfig,
} from "@norish/shared-server/config/server-config-loader";
import { childEnv } from "@norish/shared-server/lib/child-env";
import { serverLogger as log } from "@norish/shared-server/logger";
import { guardedFetch } from "@norish/shared-server/private-addresses";

const ALLOWED_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".heic", ".heif"]);
const CT_TO_EXT = new Map<string, string>([
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/avif", ".avif"],
  ["image/heic", ".heic"],
  ["image/heif", ".heic"],
  ["image/heic-sequence", ".heic"],
  ["image/heif-sequence", ".heic"],
]);

export type ImageCandidate = {
  url: string;
  width?: number;
  height?: number;
};

const RECIPES_BASE_DIR = path.join(SERVER_CONFIG.UPLOADS_DIR, "recipes");

// Configuration constants
const MAX_WIDTH = 1280;
const MAX_HEIGHT = 720;
const AVATAR_MAX_DIMENSION = 512;
const AVATAR_JPEG_QUALITY = 85;
const OCR_JPEG_QUALITY = 90;
const FETCH_TIMEOUT = 30000; // 30 seconds
const JPEG_QUALITY = 80;

// --- Utility helpers ---

function area(c: ImageCandidate): number | undefined {
  return c.width && c.height ? c.width * c.height : undefined;
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

function extFromContentType(ct?: string | null): string | undefined {
  if (!ct) return undefined;
  const mime = ct.split(";", 1)[0]?.trim().toLowerCase();

  return mime ? CT_TO_EXT.get(mime) : undefined;
}

function extFromUrl(u: string): string | undefined {
  try {
    const p = new URL(u);
    const ext = path.extname(p.pathname).toLowerCase();

    return ALLOWED_EXTS.has(ext) ? ext : undefined;
  } catch {
    return undefined;
  }
}

function extFromBuffer(buf: Buffer): string | undefined {
  if (buf.length < 12) return undefined;

  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";

  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  )
    return ".png";

  // WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  )
    return ".webp";

  // AVIF / HEIC (ISO BMFF ftyp box)
  if (
    buf.length >= 12 &&
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70
  ) {
    const brand = buf.subarray(8, 12).toString("ascii");

    if (brand === "avif" || brand === "avis") return ".avif";
    if (brand === "mif1" || brand === "msf1") {
      // Per ISO/IEC 23008-12, AVIF files may use mif1/msf1 as major_brand with
      // avif/avis in compatible_brands (4-byte entries starting at offset 16).
      const boxEnd = Math.min(buf.readUInt32BE(0), buf.length);

      for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
        const compat = buf.subarray(offset, offset + 4).toString("ascii");

        if (compat === "avif" || compat === "avis") return ".avif";
      }

      return ".heic";
    }
    if (brand === "heic" || brand.startsWith("hei") || brand.startsWith("hev")) {
      return ".heic";
    }
  }

  return undefined;
}

async function fileExists(fp: string): Promise<boolean> {
  try {
    await fs.access(fp);

    return true;
  } catch {
    return false;
  }
}

function deriveExtFromBytes(
  url: string,
  contentType: string | null | undefined,
  bytes: Buffer
): string {
  const ctExt = contentType ? extFromContentType(contentType) : undefined;

  if (ctExt) return ctExt;
  const sniff = extFromBuffer(bytes);

  if (sniff) return sniff;
  const urlExt = extFromUrl(url);

  if (urlExt) return urlExt;

  return ".jpg";
}

function uuidFromBytes(bytes: Buffer): string {
  const hashHex = crypto.createHash("sha256").update(bytes).digest("hex");

  return uuidv5(hashHex, uuidv5.URL);
}

/** Whether the bytes open with a HEIC/HEIF (non-AVIF) container signature. */
export function isHeicBuffer(buffer: Buffer): boolean {
  return extFromBuffer(buffer) === ".heic";
}

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".heic": "image/heic",
};

/** Detect a canonical image MIME type from magic bytes, including GIF. */
export function mimeTypeFromImageBuffer(buffer: Buffer): string | undefined {
  const ext = extFromBuffer(buffer);

  if (ext) return EXT_TO_MIME[ext];
  if (buffer.subarray(0, 4).toString("ascii") === "GIF8") return "image/gif";

  return undefined;
}

/** Whether the bytes open with an image signature, at any size; GIF too, which storage can't keep. */
export function isImageBuffer(buffer: Buffer): boolean {
  return extFromBuffer(buffer) !== undefined || buffer.subarray(0, 4).toString("ascii") === "GIF8";
}

export function isValidImageBuffer(buffer: Buffer): boolean {
  // Media storage also wants a minimum viable size (header + some data)
  return buffer.length >= 100 && extFromBuffer(buffer) !== undefined;
}

// --- Image normalization ---
async function decodeHeicIfNeeded(buffer: Buffer, sourceExt: string): Promise<Buffer> {
  if (sourceExt !== ".heic" && sourceExt !== ".heif") return buffer;

  // heic-convert actually expects Uint8Array despite what the types say
  const inputBytes = new Uint8Array(buffer);

  // Loaded on use: its libheif WASM is held for the life of the process.
  // libheif applies HEIF irot/imir orientation transforms during decode and
  // outputs upright pixels without EXIF orientation tags.
  const { default: convert } = await import("heic-convert");
  const outputArrayBuffer = (await convert({
    buffer: inputBytes as unknown as ArrayBuffer,
    format: "JPEG",
    quality: 0.95,
  })) as ArrayBuffer;

  return Buffer.from(new Uint8Array(outputArrayBuffer));
}

async function convertToJpeg(
  buffer: Buffer,
  sourceExt: string,
  fit: "inside" | "cover" = "inside"
): Promise<Buffer> {
  try {
    // Validate input buffer
    if (!isValidImageBuffer(buffer)) {
      throw new Error("Invalid or corrupted image buffer");
    }

    const intermediate = await decodeHeicIfNeeded(buffer, sourceExt);

    return await sharp(intermediate)
      .autoOrient()
      .resize({
        width: MAX_WIDTH,
        height: MAX_HEIGHT,
        fit,
        // A cover crop lands at exactly MAX_WIDTH×MAX_HEIGHT whatever the
        // source measured, so a Generated Image is stored at a predictable
        // size; uploads keep fitting inside without enlargement.
        withoutEnlargement: fit === "inside",
      })
      .jpeg({
        quality: JPEG_QUALITY,
        mozjpeg: true,
        progressive: true,
        chromaSubsampling: "4:2:0",
      })
      .toBuffer();
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : String(e);

    log.error({ err: e, sourceExt }, "Conversion failed");
    throw new Error(`Failed to convert ${sourceExt} to JPEG: ${errorMsg}`, { cause: e });
  }
}

/**
 * Normalize an uploaded avatar image: validates magic bytes, decodes HEIC/HEIF
 * if needed, applies EXIF orientation, strips metadata, and resizes to fit
 * within 512×512. Preserves PNG transparency when the source has an alpha
 * channel; otherwise encodes as progressive JPEG.
 */
export async function normalizeAvatarImage(
  bytes: Buffer
): Promise<{ buffer: Buffer; ext: "jpg" | "png" }> {
  if (bytes.length > SERVER_CONFIG.MAX_AVATAR_FILE_SIZE) {
    throw new Error(
      `Avatar too large: ${bytes.length} bytes (max: ${SERVER_CONFIG.MAX_AVATAR_FILE_SIZE})`
    );
  }

  const detectedExt = extFromBuffer(bytes);

  if (!isValidImageBuffer(bytes) || !detectedExt) {
    throw new Error("Buffer is not a valid image");
  }

  try {
    const intermediate = await decodeHeicIfNeeded(bytes, detectedExt);
    const metadata = await sharp(intermediate).metadata();
    let hasTransparentPixel = false;

    if (metadata.hasAlpha) {
      const stats = await sharp(intermediate).ensureAlpha().stats();

      hasTransparentPixel = (stats.channels[3]?.min ?? 255) < 255;
    }

    const pipeline = sharp(intermediate).autoOrient().resize({
      width: AVATAR_MAX_DIMENSION,
      height: AVATAR_MAX_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    });

    if (hasTransparentPixel) {
      return {
        buffer: await pipeline.png({ compressionLevel: 9 }).toBuffer(),
        ext: "png",
      };
    }

    return {
      buffer: await pipeline
        .jpeg({
          quality: AVATAR_JPEG_QUALITY,
          mozjpeg: true,
          progressive: true,
          chromaSubsampling: "4:2:0",
        })
        .toBuffer(),
      ext: "jpg",
    };
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : String(e);

    log.error({ err: e, detectedExt }, "Avatar conversion failed");
    throw new Error(`Failed to convert avatar image: ${errorMsg}`, { cause: e });
  }
}

/**
 * Prepare an image for OCR / AI vision extraction without degrading legible
 * text or shrinking tall scrolling screenshots:
 * - HEIC/HEIF and AVIF are converted to upright JPEG (broad vision-model support).
 * - JPEG/PNG/WebP with an EXIF orientation tag (> 1) are auto-oriented in their
 *   original format without resizing.
 * - Already-upright JPEG/PNG/WebP/GIF bytes pass through untouched.
 */
export async function normalizeOcrImage(
  bytes: Buffer,
  fallbackMimeType?: string
): Promise<{ buffer: Buffer; mimeType: string }> {
  if (bytes.length > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
    throw new Error(
      `Image too large: ${bytes.length} bytes (max: ${SERVER_CONFIG.MAX_IMAGE_FILE_SIZE})`
    );
  }

  if (!isImageBuffer(bytes)) {
    throw new Error("Buffer is not a valid image");
  }

  const detectedExt = extFromBuffer(bytes);
  const detectedMime = mimeTypeFromImageBuffer(bytes) ?? fallbackMimeType ?? "image/jpeg";

  // Pass GIFs through untouched.
  if (!detectedExt) {
    return { buffer: bytes, mimeType: detectedMime };
  }

  try {
    if (detectedExt === ".heic" || detectedExt === ".avif") {
      const intermediate = await decodeHeicIfNeeded(bytes, detectedExt);
      const buffer = await sharp(intermediate)
        .autoOrient()
        .jpeg({
          quality: OCR_JPEG_QUALITY,
          mozjpeg: true,
          progressive: true,
        })
        .toBuffer();

      return { buffer, mimeType: "image/jpeg" };
    }

    const metadata = await sharp(bytes).metadata();

    // Already upright: keep original bytes and format untouched so tall
    // screenshots and crisp PNG text are never downscaled or re-compressed.
    if (!metadata.orientation || metadata.orientation <= 1) {
      return { buffer: bytes, mimeType: detectedMime };
    }

    const oriented = sharp(bytes).autoOrient();

    if (detectedExt === ".png") {
      return { buffer: await oriented.png().toBuffer(), mimeType: "image/png" };
    }
    if (detectedExt === ".webp") {
      return {
        buffer: await oriented.webp({ quality: OCR_JPEG_QUALITY }).toBuffer(),
        mimeType: "image/webp",
      };
    }

    return {
      buffer: await oriented
        .jpeg({ quality: OCR_JPEG_QUALITY, mozjpeg: true, progressive: true })
        .toBuffer(),
      mimeType: "image/jpeg",
    };
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : String(e);

    log.error({ err: e, detectedExt }, "OCR image conversion failed");
    throw new Error(`Failed to convert image for OCR: ${errorMsg}`, { cause: e });
  }
}

// --- JSON-LD image normalization ---
export function normalizeJsonLdImages(imageField: any): ImageCandidate[] {
  if (!imageField) return [];

  const toCandidate = (node: any): ImageCandidate | null => {
    if (!node) return null;

    if (typeof node === "string") {
      try {
        return { url: new URL(node).toString() };
      } catch {
        // If it's not a valid URL, skip it
        return null;
      }
    }

    if (typeof node === "object") {
      const url =
        node.url || node.contentUrl || node["@id"] || node["@idUrl"] || node.src || node["@id:src"];

      if (!url) return null;

      const width = node.width ? Number(node.width) : undefined;
      const height = node.height ? Number(node.height) : undefined;

      let href = String(url);

      try {
        href = new URL(href).toString();
      } catch {
        // Invalid URL, skip it
        return null;
      }

      return { url: href, width, height };
    }

    return null;
  };

  const items = Array.isArray(imageField) ? imageField : [imageField];
  const result: ImageCandidate[] = [];

  items
    .filter((i) => i != null && i !== "")
    .forEach((i) => {
      const cand = toCandidate(i);

      if (cand) result.push(cand);
    });

  // Deduplicate by URL
  const seen = new Set<string>();

  return result.filter((c) => {
    if (seen.has(c.url)) return false;
    seen.add(c.url);

    return true;
  });
}

// --- Core image save helper ---

interface SaveImageOptions {
  /** Directory to save the image in */
  directory: string;
  /** Web URL prefix for the saved image */
  webPrefix: string;
  /** How the image meets 1280×720: uploads fit inside, generated bytes cover-crop. */
  fit?: "inside" | "cover";
}

/**
 * Core helper to save image bytes to disk with normalization.
 * All image save functions should use this internally.
 */
async function saveImageBytesCore(bytes: Buffer, options: SaveImageOptions): Promise<string> {
  await ensureDir(options.directory);

  // Validate buffer size
  if (bytes.length > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
    throw new Error(
      `Image too large: ${bytes.length} bytes (max: ${SERVER_CONFIG.MAX_IMAGE_FILE_SIZE})`
    );
  }

  // Validate it's an image
  if (!isValidImageBuffer(bytes)) {
    throw new Error("Buffer is not a valid image");
  }

  const detectedExt = extFromBuffer(bytes);

  if (!detectedExt) {
    throw new Error("Could not detect image format");
  }

  // Normalize to JPEG
  const convertedBytes = await convertToJpeg(bytes, detectedExt, options.fit ?? "inside");
  const finalBytes = Buffer.from(new Uint8Array(convertedBytes));

  const id = uuidFromBytes(finalBytes);
  const fileName = `${id}.jpg`;
  const filePath = path.join(options.directory, fileName);

  if (!(await fileExists(filePath))) {
    await fs.writeFile(filePath, finalBytes);
  }

  return `${options.webPrefix}/${fileName}`;
}

// --- Core image delete helper ---

/** Refuses a file outside the folder of the recipe whose row or request names it. */
function assertFileOfRecipe(urlRecipeId: string, ownerRecipeId: string): void {
  if (!/^[a-f0-9-]{36}$/i.test(urlRecipeId)) throw new Error("Invalid recipe ID in URL");
  if (urlRecipeId.toLowerCase() !== ownerRecipeId.toLowerCase()) {
    throw new Error("Not a file of this recipe");
  }
}

interface DeleteImageOptions {
  /** URL pattern regex with named groups: recipeId, filename */
  urlPattern: RegExp;
  /** Function to build the file path from matched groups */
  buildPath: (recipeId: string, filename: string) => string;
  /** Log label for this image type */
  label: string;
}

/**
 * Core helper to delete an image by URL.
 * All image delete functions should use this internally.
 */
async function deleteImageByUrlCore(
  url: string,
  ownerRecipeId: string,
  options: DeleteImageOptions
): Promise<void> {
  const match = url.match(options.urlPattern);

  if (!match) {
    throw new Error(`Invalid ${options.label} image URL format`);
  }

  const recipeId = match[1]!;
  const filename = match[2]!;

  assertFileOfRecipe(recipeId, ownerRecipeId);

  // Validate filename
  if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(filename)) {
    throw new Error("Invalid filename in URL");
  }

  const filePath = options.buildPath(recipeId, filename);

  try {
    await fs.unlink(filePath);
    log.info({ recipeId, filename }, `Deleted ${options.label} image`);
  } catch (err) {
    log.warn({ err, recipeId, filename }, `Could not delete ${options.label} image`);
    throw err;
  }
}

// --- Main functions ---

/**
 * Download an image from URL and save to recipe directory.
 * Path: uploads/recipes/{recipeId}/{hash}.jpg
 * URL: /recipes/{recipeId}/{hash}.jpg
 */
export async function downloadImage(url: string, recipeId: string): Promise<string> {
  const recipeDir = path.join(RECIPES_BASE_DIR, recipeId);

  await ensureDir(recipeDir);

  // Validate URL
  try {
    new URL(url);
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }

  // The URL comes from an imported page, so it reaches only what a page fetch may.
  const { allowPrivateAddresses } = await getPageRenderersConfig();
  const res = await guardedFetch(
    url,
    { signal: AbortSignal.timeout(FETCH_TIMEOUT) },
    allowPrivateAddresses
  );

  if (!res.ok || !res.body) {
    throw new Error(`Failed to download image: ${res.status} ${res.statusText}`);
  }

  // Check content type
  const contentType = res.headers.get("content-type") || undefined;

  if (contentType && !contentType.startsWith("image/")) {
    throw new Error(`URL does not return an image (content-type: ${contentType})`);
  }

  // Check content length if available
  const contentLength = res.headers.get("content-length");

  if (contentLength && parseInt(contentLength) > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
    throw new Error(
      `Image too large: ${contentLength} bytes (max: ${SERVER_CONFIG.MAX_IMAGE_FILE_SIZE})`
    );
  }

  const arrayBuffer = await res.arrayBuffer();

  // Check actual size
  if (arrayBuffer.byteLength > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
    throw new Error(
      `Image too large: ${arrayBuffer.byteLength} bytes (max: ${SERVER_CONFIG.MAX_IMAGE_FILE_SIZE})`
    );
  }

  let bytes = Buffer.from(new Uint8Array(arrayBuffer));

  const ext = deriveExtFromBytes(url, contentType, bytes);

  // Validate it's actually an image
  if (!isValidImageBuffer(bytes)) {
    throw new Error("Downloaded file is not a valid image");
  }

  // Normalize everything to JPEG
  const actualExt = extFromBuffer(bytes) ?? ext;

  if ([".heic", ".heif", ".avif", ".png", ".webp", ".jpg", ".jpeg"].includes(actualExt)) {
    const convertedBytes = await convertToJpeg(bytes, actualExt);

    bytes = Buffer.from(new Uint8Array(convertedBytes));
  }

  const id = uuidFromBytes(bytes);
  const fileName = `${id}.jpg`;
  const filePath = path.join(recipeDir, fileName);

  if (!(await fileExists(filePath))) {
    await fs.writeFile(filePath, bytes);
  }

  return `/recipes/${recipeId}/${fileName}`;
}

/**
 * Download best image from JSON-LD field.
 * Path: uploads/recipes/{recipeId}/{hash}.jpg
 */
export async function downloadBestImageFromJsonLd(
  imageField: any,
  recipeId: string
): Promise<string | undefined> {
  const candidates = normalizeJsonLdImages(imageField);

  if (!candidates.length) {
    return undefined;
  }

  // Sort by area (largest first), with unknown sizes at the end
  const ordered = (() => {
    const withArea = candidates
      .map((c) => ({ c, a: area(c) }))
      .filter((x): x is { c: ImageCandidate; a: number } => typeof x.a === "number")
      .sort((x, y) => y.a - x.a)
      .map((x) => x.c);

    const withoutArea = candidates.filter((c) => !area(c));

    return [...withArea, ...withoutArea];
  })();

  // Try each candidate in order
  for (const cand of ordered) {
    try {
      return await downloadImage(cand.url, recipeId);
    } catch (_e) {
      // Fail silently and try next
    }
  }

  return undefined;
}

/**
 * Save image bytes to recipe directory.
 * Path: uploads/recipes/{recipeId}/{hash}.jpg
 * URL: /recipes/{recipeId}/{hash}.jpg
 */
export async function saveImageBytes(bytes: Buffer, recipeId: string): Promise<string> {
  return saveImageBytesCore(bytes, {
    directory: path.join(RECIPES_BASE_DIR, recipeId),
    webPrefix: `/recipes/${recipeId}`,
  });
}

/**
 * Save Generated Image bytes: the cover-crop variant of the recipe-image
 * save. The stored file is exactly 1280×720 whatever the provider drew, so
 * an uploads directory grows predictably; the same size and format
 * validation applies as for an upload.
 * Path: uploads/recipes/{recipeId}/{hash}.jpg
 * URL: /recipes/{recipeId}/{hash}.jpg
 */
export async function saveGeneratedImageBytes(bytes: Buffer, recipeId: string): Promise<string> {
  return saveImageBytesCore(bytes, {
    directory: path.join(RECIPES_BASE_DIR, recipeId),
    webPrefix: `/recipes/${recipeId}`,
    fit: "cover",
  });
}

/**
 * Save step image bytes to recipe steps directory.
 * Path: uploads/recipes/{recipeId}/steps/{hash}.jpg
 * URL: /recipes/{recipeId}/steps/{hash}.jpg
 */
export async function saveStepImageBytes(bytes: Buffer, recipeId: string): Promise<string> {
  return saveImageBytesCore(bytes, {
    directory: path.join(RECIPES_BASE_DIR, recipeId, "steps"),
    webPrefix: `/recipes/${recipeId}/steps`,
  });
}

/**
 * Delete recipe image by URL.
 * URL format: /recipes/{recipeId}/{hash}.jpg
 */
export async function deleteImageByUrl(url: string, recipeId: string): Promise<void> {
  return deleteImageByUrlCore(url, recipeId, {
    urlPattern: /^\/recipes\/([a-f0-9-]+)\/([^/]+)$/i,
    buildPath: (recipeId, filename) => path.join(RECIPES_BASE_DIR, recipeId, filename),
    label: "recipe",
  });
}

/** After a failed row insert: removes the file unless a row still names it (files are named by content). */
export async function deleteUnreferencedRecipeFile(url: string, recipeId: string): Promise<void> {
  const { isRecipeMediaReferenced } = await import("@norish/db/repositories/recipes");

  if (await isRecipeMediaReferenced(url)) return;
  if (/\/video-[^/]+$/.test(url)) await deleteVideoByUrl(url, recipeId);
  else await deleteImageByUrl(url, recipeId);
}

/**
 * Delete step image by URL.
 * URL format: /recipes/{recipeId}/steps/{hash}.jpg
 */
export async function deleteStepImageByUrl(url: string, recipeId: string): Promise<void> {
  return deleteImageByUrlCore(url, recipeId, {
    urlPattern: /^\/recipes\/([a-f0-9-]+)\/steps\/([^/]+)$/i,
    buildPath: (recipeId, filename) => path.join(RECIPES_BASE_DIR, recipeId, "steps", filename),
    label: "step",
  });
}

/**
 * Delete entire recipe directory (all images including steps).
 */
export async function deleteRecipeImagesDir(recipeId: string): Promise<void> {
  const recipeDir = path.join(RECIPES_BASE_DIR, recipeId);

  try {
    const exists = await fs
      .access(recipeDir)
      .then(() => true)
      .catch(() => false);

    if (!exists) {
      log.debug({ recipeId, recipeDir }, "Recipe images directory does not exist, skipping");

      return;
    }

    await fs.rm(recipeDir, { recursive: true, force: true });
    log.info({ recipeId, recipeDir }, "Deleted recipe images directory");
  } catch (err) {
    log.warn({ err, recipeId, recipeDir }, "Could not delete recipe images directory");
  }
}

/**
 * Delete step images directory only.
 */
export async function deleteRecipeStepImagesDir(recipeId: string): Promise<void> {
  const stepImagesDir = path.join(RECIPES_BASE_DIR, recipeId, "steps");

  try {
    await fs.rm(stepImagesDir, { recursive: true, force: true });
    log.info({ recipeId }, "Deleted step images directory");
  } catch (err) {
    // Ignore errors (directory might not exist)
    log.warn({ err, recipeId }, "Could not delete step images directory");
  }
}

const COOKBOOKS_BASE_DIR = path.join(SERVER_CONFIG.UPLOADS_DIR, "cookbooks");

/**
 * Save a cookbook's uploaded cover.
 * Path: uploads/cookbooks/{cookbookId}/{hash}.jpg
 * URL: /cookbooks/{cookbookId}/{hash}.jpg
 */
export async function saveCookbookImageBytes(bytes: Buffer, cookbookId: string): Promise<string> {
  return saveImageBytesCore(bytes, {
    directory: path.join(COOKBOOKS_BASE_DIR, cookbookId),
    webPrefix: `/cookbooks/${cookbookId}`,
  });
}

/**
 * Delete every file in a cookbook's upload directory except the one `keep`
 * points at, so a replaced cover and uploads that were never saved go too.
 * No `keep` removes the directory.
 */
export async function sweepCookbookImages(cookbookId: string, keep?: string | null): Promise<void> {
  const directory = path.join(COOKBOOKS_BASE_DIR, cookbookId);
  const kept = keep ? path.basename(keep) : null;

  try {
    if (!kept) {
      await fs.rm(directory, { recursive: true, force: true });

      return;
    }

    const files = await fs.readdir(directory).catch(() => [] as string[]);

    await Promise.all(
      files
        .filter((file) => file !== kept)
        .map((file) => fs.rm(path.join(directory, file), { force: true }))
    );
  } catch (err) {
    log.warn({ err, cookbookId }, "Could not sweep cookbook images");
  }
}

/**
 * Download all images from JSON-LD image field, up to maxImages count.
 * Returns array of web URLs for successfully downloaded images.
 * Prioritizes larger images first based on dimensions metadata.
 * Path: uploads/recipes/{recipeId}/{hash}.jpg
 */
export async function downloadAllImagesFromJsonLd(
  imageField: any,
  recipeId: string,
  maxImages: number = 10
): Promise<string[]> {
  const candidates = normalizeJsonLdImages(imageField);

  if (!candidates.length) {
    return [];
  }

  // Sort by area (largest first), with unknown sizes at the end
  const ordered = (() => {
    const withArea = candidates
      .map((c) => ({ c, a: area(c) }))
      .filter((x): x is { c: ImageCandidate; a: number } => typeof x.a === "number")
      .sort((x, y) => y.a - x.a)
      .map((x) => x.c);

    const withoutArea = candidates.filter((c) => !area(c));

    return [...withArea, ...withoutArea];
  })();

  const downloadedUrls: string[] = [];

  // Try each candidate in order up to maxImages
  for (const cand of ordered) {
    if (downloadedUrls.length >= maxImages) break;

    try {
      const webUrl = await downloadImage(cand.url, recipeId);

      downloadedUrls.push(webUrl);
    } catch (_e) {
      // Fail silently and try next
      log.debug({ url: cand.url }, "Failed to download image, trying next");
    }
  }

  return downloadedUrls;
}

// --- Video File Helpers ---

function videoMimeFromExt(ext: string): string {
  const mimes: Record<string, string> = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".avi": "video/x-msvideo",
  };

  return mimes[ext] || "video/mp4";
}

export interface ConvertToMp4Result {
  /** Path to the MP4 file (may be same as input if already MP4) */
  filePath: string;
  /** Whether conversion was performed */
  converted: boolean;
  /** Method used: 'none', 'remux', 'transcode', 'original' */
  method: "none" | "remux" | "transcode" | "original";
}

interface VideoCodecInfo {
  videoCodec: string | null;
  audioCodec: string | null;
}

function normalizeCodecName(codec: string | null | undefined): string | null {
  if (!codec) return null;

  return codec.trim().toLowerCase();
}

/**
 * Browser-safe MP4 profile:
 * Video: H.264/AVC
 * Audio: AAC/MP3 (or no audio)
 */
export function isWebPlayableMp4CodecPair(
  videoCodec: string | null | undefined,
  audioCodec: string | null | undefined
): boolean {
  const normalizedVideo = normalizeCodecName(videoCodec);

  if (!normalizedVideo) return false;

  const isVideoCompatible =
    normalizedVideo === "h264" || normalizedVideo === "avc" || normalizedVideo.startsWith("avc1");

  if (!isVideoCompatible) return false;

  const normalizedAudio = normalizeCodecName(audioCodec);

  if (!normalizedAudio) return true;

  return (
    normalizedAudio === "aac" || normalizedAudio === "mp3" || normalizedAudio.startsWith("mp4a")
  );
}

async function resolveFfprobePath(ffmpegPath: string): Promise<string> {
  const ffprobeBinary = process.platform === "win32" ? "ffprobe.exe" : "ffprobe";
  const siblingPath = path.join(path.dirname(ffmpegPath), ffprobeBinary);

  if (await fileExists(siblingPath)) {
    return siblingPath;
  }

  // Fallback to PATH lookup.
  return ffprobeBinary;
}

async function probeVideoCodecs(
  inputPath: string,
  ffmpegPath: string
): Promise<VideoCodecInfo | null> {
  const ffprobePath = await resolveFfprobePath(ffmpegPath);

  return new Promise((resolve) => {
    const proc = spawn(
      ffprobePath,
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_entries",
        "stream=codec_type,codec_name",
        "-i",
        inputPath,
      ],
      { stdio: ["ignore", "pipe", "pipe"], env: childEnv() }
    );

    let stdout = "";
    let stderr = "";

    proc.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    proc.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("error", (err) => {
      log.debug({ err, ffprobePath }, "Failed to start ffprobe");
      resolve(null);
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        log.debug({ ffprobePath, code, stderr: stderr.slice(-500) }, "ffprobe failed");
        resolve(null);

        return;
      }

      try {
        const parsed = JSON.parse(stdout) as {
          streams?: Array<{ codec_type?: string; codec_name?: string }>;
        };
        const streams = parsed.streams ?? [];
        const videoCodec = streams.find((s) => s.codec_type === "video")?.codec_name ?? null;
        const audioCodec = streams.find((s) => s.codec_type === "audio")?.codec_name ?? null;

        resolve({ videoCodec, audioCodec });
      } catch (err) {
        log.debug({ err, ffprobePath }, "Failed to parse ffprobe output");
        resolve(null);
      }
    });
  });
}

/**
 * Convert video to MP4 format if needed.
 * Strategy:
 * Keep only browser-compatible MP4 (H.264 + AAC/MP3)
 * Remux non-MP4 only when codecs are already compatible
 * Transcode everything else to H.264/AAC
 */
export async function convertToMp4(
  inputPath: string,
  ffmpegPath: string | null
): Promise<ConvertToMp4Result> {
  const ext = path.extname(inputPath).toLowerCase();

  if (!ffmpegPath) {
    log.warn({ inputPath }, "ffmpeg not available, keeping original format");

    return { filePath: inputPath, converted: false, method: "original" };
  }

  const codecInfo = await probeVideoCodecs(inputPath, ffmpegPath);
  const browserCompatibleMp4 = isWebPlayableMp4CodecPair(
    codecInfo?.videoCodec,
    codecInfo?.audioCodec
  );

  // MP4 can be kept only when codecs are browser-friendly (e.g. H.264 + AAC).
  if (ext === ".mp4" && browserCompatibleMp4) {
    log.debug(
      {
        inputPath,
        videoCodec: codecInfo?.videoCodec ?? null,
        audioCodec: codecInfo?.audioCodec ?? null,
      },
      "Video is already browser-compatible MP4, no conversion needed"
    );

    return { filePath: inputPath, converted: false, method: "none" };
  }

  const dir = path.dirname(inputPath);
  const baseName = path.basename(inputPath, ext);
  const outputBaseName = ext === ".mp4" ? `${baseName}-normalized` : baseName;
  const outputPath = path.join(dir, `${outputBaseName}.mp4`);

  // Try remux first only for non-MP4 sources that already use browser-compatible codecs.
  if (ext !== ".mp4" && browserCompatibleMp4) {
    try {
      log.debug({ inputPath, outputPath }, "Attempting video remux to MP4");

      await runFfmpeg(ffmpegPath, [
        "-i",
        inputPath,
        "-c",
        "copy", // Copy streams without re-encoding
        "-movflags",
        "+faststart", // Optimize for web streaming
        outputPath,
      ]);

      // Verify output exists and has content
      const stats = await fs.stat(outputPath);

      if (stats.size > 0) {
        // Remove original file
        await fs.unlink(inputPath).catch(() => {});
        log.info({ inputPath, outputPath, size: stats.size }, "Video remuxed to MP4 successfully");

        return { filePath: outputPath, converted: true, method: "remux" };
      }
    } catch (remuxErr) {
      log.debug({ err: remuxErr }, "Remux failed, trying transcode");
      // Remove failed output if it exists
      await fs.unlink(outputPath).catch(() => {});
    }
  }

  // Fallback to transcode (slower, but handles incompatible codecs)
  try {
    log.debug({ inputPath, outputPath }, "Attempting video transcode to MP4");

    await runFfmpeg(ffmpegPath, [
      "-i",
      inputPath,
      "-c:v",
      "libx264", // Re-encode video to H.264
      "-preset",
      "fast", // Balance speed vs compression
      "-crf",
      "23", // Quality (lower = better, 23 is good default)
      "-c:a",
      "aac", // Re-encode audio to AAC
      "-b:a",
      "128k", // Audio bitrate
      "-movflags",
      "+faststart",
      outputPath,
    ]);

    const stats = await fs.stat(outputPath);

    if (stats.size > 0) {
      await fs.unlink(inputPath).catch(() => {});
      log.info({ inputPath, outputPath, size: stats.size }, "Video transcoded to MP4 successfully");

      return { filePath: outputPath, converted: true, method: "transcode" };
    }
  } catch (transcodeErr) {
    log.warn({ err: transcodeErr }, "Transcode failed, keeping original format");
    await fs.unlink(outputPath).catch(() => {});
  }

  // Keep original if all conversion attempts failed
  log.warn({ inputPath }, "All conversion attempts failed, keeping original format");

  return { filePath: inputPath, converted: false, method: "original" };
}

/**
 * Run ffmpeg command and return a promise.
 */
function runFfmpeg(ffmpegPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, ["-y", ...args], {
      stdio: ["ignore", "pipe", "pipe"],
      env: childEnv(),
    });

    let stderr = "";

    proc.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });

    proc.on("error", (err) => {
      reject(err);
    });
  });
}

export interface SavedVideo {
  /** Web URL path to the video */
  video: string;
  /** Video duration in seconds (if known) */
  duration: number | null;
}

/**
 * Save a video file to the recipe directory.
 * Path: uploads/recipes/{recipeId}/video-{timestamp}.mp4
 * URL: /recipes/{recipeId}/video-{timestamp}.mp4
 */
export async function saveVideoFile(
  sourcePath: string,
  recipeId: string,
  duration?: number
): Promise<SavedVideo> {
  const recipeDir = path.join(RECIPES_BASE_DIR, recipeId);

  await ensureDir(recipeDir);

  // Validate file size
  const stats = await fs.stat(sourcePath);
  const maxVideoFileSize = await getMaxVideoFileSize();

  if (stats.size > maxVideoFileSize) {
    throw new Error(`Video file too large: ${stats.size} bytes (max: ${maxVideoFileSize})`);
  }

  const ext = path.extname(sourcePath).toLowerCase();
  const timestamp = Date.now();
  const fileName = `video-${timestamp}${ext}`;
  const destPath = path.join(recipeDir, fileName);

  // Copy file to recipe directory
  await fs.copyFile(sourcePath, destPath);

  log.info({ sourcePath, destPath, size: stats.size }, "Video file saved");

  return {
    video: `/recipes/${recipeId}/${fileName}`,
    duration: duration ?? null,
  };
}

/**
 * Get MIME type for a video file extension.
 */
export function getVideoMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();

  return videoMimeFromExt(ext);
}

/**
 * Valid video extensions for uploaded videos
 */
const ALLOWED_VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v"]);

/**
 * Detect video extension from buffer magic bytes
 */
function extFromVideoBuffer(buf: Buffer): string | undefined {
  if (buf.length < 12) return undefined;

  // MP4/M4V/MOV (ftyp box)
  if (
    buf.length >= 12 &&
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70
  ) {
    const brand = buf.subarray(8, 12).toString("ascii");

    // Common MP4 brands
    if (
      brand === "isom" ||
      brand === "iso2" ||
      brand === "mp41" ||
      brand === "mp42" ||
      brand === "avc1" ||
      brand === "M4V " ||
      brand === "M4VP"
    ) {
      return ".mp4";
    }
    // QuickTime
    if (brand === "qt  " || brand === "moov") {
      return ".mov";
    }

    // Default to mp4 for ftyp containers
    return ".mp4";
  }

  // WebM (EBML header)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return ".webm";
  }

  return undefined;
}

/**
 * Save video bytes to recipe directory.
 * Path: uploads/recipes/{recipeId}/video-{timestamp}.{ext}
 * URL: /recipes/{recipeId}/video-{timestamp}.{ext}
 */
export async function saveVideoBytes(
  bytes: Buffer,
  recipeId: string,
  originalExt?: string,
  duration?: number
): Promise<SavedVideo> {
  const recipeDir = path.join(RECIPES_BASE_DIR, recipeId);

  await ensureDir(recipeDir);

  // Validate buffer size
  const maxVideoFileSize = await getMaxVideoFileSize();

  if (bytes.length > maxVideoFileSize) {
    throw new Error(`Video too large: ${bytes.length} bytes (max: ${maxVideoFileSize})`);
  }

  // Detect extension from magic bytes or use provided
  let ext = extFromVideoBuffer(bytes);

  if (!ext && originalExt) {
    const normalizedExt = originalExt.startsWith(".")
      ? originalExt.toLowerCase()
      : `.${originalExt.toLowerCase()}`;

    if (ALLOWED_VIDEO_EXTS.has(normalizedExt)) {
      ext = normalizedExt;
    }
  }
  if (!ext) {
    ext = ".mp4"; // Default to mp4
  }

  const timestamp = Date.now();
  const fileName = `video-${timestamp}${ext}`;
  const filePath = path.join(recipeDir, fileName);

  await fs.writeFile(filePath, bytes);

  log.info({ recipeId, fileName, size: bytes.length }, "Video bytes saved");

  return {
    video: `/recipes/${recipeId}/${fileName}`,
    duration: duration ?? null,
  };
}

/**
 * Delete recipe video by URL.
 * URL format: /recipes/{recipeId}/video-{timestamp}.{ext}
 */
export async function deleteVideoByUrl(url: string, ownerRecipeId: string): Promise<void> {
  // Match video URLs: /recipes/{uuid}/video-{timestamp}.{ext}
  const match = url.match(/^\/recipes\/([a-f0-9-]+)\/(video-[^/]+)$/i);

  if (!match) {
    throw new Error("Invalid video URL format");
  }

  const recipeId = match[1]!;
  const filename = match[2]!;

  assertFileOfRecipe(recipeId, ownerRecipeId);

  // Validate filename pattern
  if (!/^video-\d+\.[a-zA-Z0-9]+$/.test(filename)) {
    throw new Error("Invalid video filename in URL");
  }

  const filePath = path.join(RECIPES_BASE_DIR, recipeId, filename);

  try {
    await fs.unlink(filePath);
    log.info({ recipeId, filename }, "Deleted video file");
  } catch (err) {
    log.warn({ err, recipeId, filename }, "Could not delete video file");
    throw err;
  }
}
