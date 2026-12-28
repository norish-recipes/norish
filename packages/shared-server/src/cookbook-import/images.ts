import sharp from "sharp";

export interface NormalizedBookImage {
  bytes: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  ext: ".jpg" | ".png" | ".webp";
  width: number;
  height: number;
}

const DEFAULT_MIN_DIM = 150;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Filter decorative ornaments below `minDim` (unless `isCover`) and normalize
 * the image to a Norish-compatible RGB JPEG/PNG/WebP within `maxBytes`.
 */
export async function normalizeBookImage(
  rawBytes: Buffer,
  options?: { isCover?: boolean; minDim?: number; maxBytes?: number }
): Promise<NormalizedBookImage | null> {
  const isCover = options?.isCover ?? false;
  const minDim = options?.minDim ?? DEFAULT_MIN_DIM;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;

  try {
    const metadata = await sharp(rawBytes).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;

    if (width === 0 || height === 0) return null;
    if (!isCover && Math.min(width, height) < minDim) return null;

    const format = metadata.format;
    const isRgbLike = metadata.space === "srgb" || metadata.space === "b-w";

    if (
      (format === "jpeg" || format === "png" || format === "webp") &&
      isRgbLike &&
      rawBytes.byteLength <= maxBytes
    ) {
      const mimeType =
        format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
      const ext = format === "png" ? ".png" : format === "webp" ? ".webp" : ".jpg";

      return { bytes: rawBytes, mimeType, ext, width, height };
    }

    // Convert unsupported formats/color spaces (CMYK, TIFF, GIF, oversized) to RGB JPEG.
    const encoded = await sharp(rawBytes)
      .rotate()
      .toColorspace("srgb")
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });

    if (encoded.data.byteLength > maxBytes) return null;

    return {
      bytes: encoded.data,
      mimeType: "image/jpeg",
      ext: ".jpg",
      width: encoded.info.width,
      height: encoded.info.height,
    };
  } catch {
    return null;
  }
}
