// @vitest-environment node
/**
 * Mobile image format conversion and EXIF orientation normalization across
 * recipe uploads, avatars, and OCR image imports.
 */
import { mkdtempSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const uploadsDir = mkdtempSync(path.join(os.tmpdir(), "image-normalization-test-"));

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: {
    UPLOADS_DIR: uploadsDir,
    MAX_IMAGE_FILE_SIZE: 10 * 1024 * 1024,
    MAX_AVATAR_FILE_SIZE: 5 * 1024 * 1024,
  },
}));

const heicConvertMock = vi.hoisted(() => vi.fn());

vi.mock("heic-convert", () => ({ default: heicConvertMock }));

const { normalizeAvatarImage, normalizeOcrImage, saveImageBytes } =
  await import("@norish/shared-server/media/storage");

const RECIPE_ID = "0c7fcd0e-4f1a-4f5f-9a5e-92b1a54d21aa";

/**
 * Draw an asymmetric image with a distinct red marker in the raw top-left
 * corner on a blue canvas, optionally tagged with an EXIF orientation (1-8).
 */
async function orientedJpeg(width: number, height: number, orientation?: number): Promise<Buffer> {
  const mark = Math.max(20, Math.floor(Math.min(width, height) / 4));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect x="0" y="0" width="${width}" height="${height}" fill="#0000ff"/>
    <rect x="0" y="0" width="${mark}" height="${mark}" fill="#ff0000"/>
  </svg>`;

  const pipeline = sharp(Buffer.from(svg));

  if (orientation !== undefined) {
    pipeline.withMetadata({ orientation });
  }

  return pipeline.jpeg({ quality: 95 }).toBuffer();
}

/** Sample RGB pixel at (x, y) in a decoded image buffer. */
async function pixelAt(buffer: Buffer, x: number, y: number) {
  const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * info.channels;

  return { r: data[at]!, g: data[at + 1]!, b: data[at + 2]! };
}

/** Minimal valid ftyp box for HEIC/HEIF magic-byte detection (>= 100 bytes). */
function fakeHeicBytes(brand: "heic" | "mif1"): Buffer {
  const buf = Buffer.alloc(128);

  buf.writeUInt32BE(24, 0);
  buf.write("ftyp", 4, "ascii");
  buf.write(brand, 8, "ascii");

  return buf;
}

beforeEach(() => {
  heicConvertMock.mockReset();
});

afterAll(async () => {
  await fs.rm(uploadsDir, { recursive: true, force: true });
});

describe("EXIF orientation normalization", () => {
  it("auto-orients orientation 6 (90° CW) and resizes using post-rotation dimensions", async () => {
    // Regression: 1000×600 fits within 1280×720 pre-rotation, but becomes 600×1000
    // after 90° CW rotation and must resize to 432×720.
    const input = await orientedJpeg(1000, 600, 6);
    const url = await saveImageBytes(input, RECIPE_ID);
    const saved = await fs.readFile(path.join(uploadsDir, url.slice(1)));
    const meta = await sharp(saved).metadata();

    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(432);
    expect(meta.height).toBe(720);
    expect(meta.orientation).toBeUndefined();
    expect(meta.exif).toBeUndefined();

    // Top-left red rotated 90° CW lands in the top-right corner.
    const topRight = await pixelAt(saved, meta.width! - 10, 10);
    const topLeft = await pixelAt(saved, 10, 10);

    expect(topRight.r).toBeGreaterThan(200);
    expect(topRight.b).toBeLessThan(50);
    expect(topLeft.b).toBeGreaterThan(200);
  });

  it("auto-orients orientation 3 (180°) and orientation 8 (90° CCW)", async () => {
    const rot180 = await normalizeAvatarImage(await orientedJpeg(400, 200, 3));
    const meta180 = await sharp(rot180.buffer).metadata();

    expect(rot180.ext).toBe("jpg");
    expect(meta180.width).toBe(400);
    expect(meta180.height).toBe(200);
    expect(meta180.orientation).toBeUndefined();
    expect(meta180.exif).toBeUndefined();
    // Top-left red rotated 180° lands in the bottom-right corner.
    const bottomRight = await pixelAt(rot180.buffer, meta180.width! - 10, meta180.height! - 10);

    expect(bottomRight.r).toBeGreaterThan(200);
    expect(bottomRight.b).toBeLessThan(50);

    const rot270 = await normalizeOcrImage(await orientedJpeg(400, 200, 8));
    const meta270 = await sharp(rot270.buffer).metadata();

    expect(rot270.mimeType).toBe("image/jpeg");
    expect(meta270.width).toBe(200);
    expect(meta270.height).toBe(400);
    expect(meta270.orientation).toBeUndefined();
    // Top-left red rotated 90° CCW lands in the bottom-left corner.
    const bottomLeft = await pixelAt(rot270.buffer, 10, meta270.height! - 10);

    expect(bottomLeft.r).toBeGreaterThan(200);
    expect(bottomLeft.b).toBeLessThan(50);
  });
});

describe("mobile image format conversion", () => {
  it.each(["jpeg", "png", "webp", "avif"] as const)(
    "handles %s across recipe, avatar, and OCR normalization",
    async (format) => {
      const base = sharp({
        create: { width: 120, height: 80, channels: 3, background: { r: 220, g: 80, b: 40 } },
      });
      const input =
        format === "jpeg"
          ? await base.jpeg().toBuffer()
          : format === "png"
            ? await base.png().toBuffer()
            : format === "webp"
              ? await base.webp().toBuffer()
              : await base.avif().toBuffer();

      const recipeUrl = await saveImageBytes(input, RECIPE_ID);
      const recipeMeta = await sharp(
        await fs.readFile(path.join(uploadsDir, recipeUrl.slice(1)))
      ).metadata();

      expect(recipeMeta.format).toBe("jpeg");

      const avatar = await normalizeAvatarImage(input);
      const avatarMeta = await sharp(avatar.buffer).metadata();

      expect(avatar.ext).toBe("jpg");
      expect(avatarMeta.format).toBe("jpeg");

      const ocr = await normalizeOcrImage(input);
      const ocrMeta = await sharp(ocr.buffer).metadata();

      if (format === "avif") {
        expect(ocr.mimeType).toBe("image/jpeg");
        expect(ocrMeta.format).toBe("jpeg");
      } else {
        // Upright JPEG/PNG/WebP pass through untouched for maximum OCR legibility.
        expect(ocr.buffer).toBe(input);
        expect(ocr.mimeType).toBe(`image/${format}`);
      }
    }
  );

  it.each(["heic", "mif1"] as const)(
    "decodes %s HEIC/HEIF containers through heic-convert for recipes, avatars, and OCR",
    async (brand) => {
      const decodedJpeg = await orientedJpeg(300, 400);

      heicConvertMock.mockResolvedValue(
        decodedJpeg.buffer.slice(
          decodedJpeg.byteOffset,
          decodedJpeg.byteOffset + decodedJpeg.byteLength
        )
      );

      const heic = fakeHeicBytes(brand);

      const recipeUrl = await saveImageBytes(heic, RECIPE_ID);
      const recipeMeta = await sharp(
        await fs.readFile(path.join(uploadsDir, recipeUrl.slice(1)))
      ).metadata();

      expect(recipeMeta.format).toBe("jpeg");
      expect(recipeMeta.width).toBe(300);
      expect(recipeMeta.height).toBe(400);

      const avatar = await normalizeAvatarImage(heic);
      const avatarMeta = await sharp(avatar.buffer).metadata();

      expect(avatar.ext).toBe("jpg");
      expect(avatarMeta.format).toBe("jpeg");

      const ocr = await normalizeOcrImage(heic);
      const ocrMeta = await sharp(ocr.buffer).metadata();

      expect(ocr.mimeType).toBe("image/jpeg");
      expect(ocrMeta.format).toBe("jpeg");
      expect(heicConvertMock).toHaveBeenCalledTimes(3);
    }
  );

  it("preserves transparency as PNG for transparent avatars instead of filling black", async () => {
    const transparentPng = await sharp({
      create: { width: 200, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();

    const avatar = await normalizeAvatarImage(transparentPng);
    const meta = await sharp(avatar.buffer).metadata();
    const { data } = await sharp(avatar.buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(avatar.ext).toBe("png");
    expect(meta.format).toBe("png");
    expect(meta.hasAlpha).toBe(true);
    expect(data[3]).toBe(0);
  });

  it("converts fully opaque RGBA PNG avatars to JPEG instead of keeping PNG", async () => {
    const opaqueRgbaPng = await sharp({
      create: {
        width: 200,
        height: 200,
        channels: 4,
        background: { r: 120, g: 180, b: 90, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const avatar = await normalizeAvatarImage(opaqueRgbaPng);
    const meta = await sharp(avatar.buffer).metadata();

    expect(avatar.ext).toBe("jpg");
    expect(meta.format).toBe("jpeg");
  });

  it("preserves tall scrolling screenshots untouched in normalizeOcrImage", async () => {
    // Regression: a tall phone screenshot (1170×4000) must not be shrunk into
    // a 2048×2048 box that makes recipe text unreadable.
    const tallScreenshot = await sharp({
      create: { width: 1170, height: 4000, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();

    const ocr = await normalizeOcrImage(tallScreenshot);
    const meta = await sharp(ocr.buffer).metadata();

    expect(ocr.buffer).toBe(tallScreenshot);
    expect(ocr.mimeType).toBe("image/png");
    expect(meta.width).toBe(1170);
    expect(meta.height).toBe(4000);
  });

  it("caps avatar output at 512px", async () => {
    const large = await orientedJpeg(2400, 1200);
    const avatar = await normalizeAvatarImage(large);
    const avatarMeta = await sharp(avatar.buffer).metadata();

    expect(avatarMeta.width).toBe(512);
    expect(avatarMeta.height).toBe(256);
  });

  it("routes mif1 containers with avif compatible brand to sharp rather than heic-convert", async () => {
    const avif = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 40, g: 180, b: 80 } },
    })
      .avif()
      .toBuffer();
    // Rewrite major_brand to mif1 while keeping avif in compatible_brands (ISO/IEC 23008-12).
    const mif1Avif = Buffer.from(avif);

    mif1Avif.write("mif1", 8, "ascii");

    const avatar = await normalizeAvatarImage(mif1Avif);
    const avatarMeta = await sharp(avatar.buffer).metadata();

    expect(avatar.ext).toBe("jpg");
    expect(avatarMeta.format).toBe("jpeg");
    expect(heicConvertMock).not.toHaveBeenCalled();
  });

  it("rejects oversized avatar and OCR buffers", async () => {
    const oversizedAvatar = Buffer.alloc(5 * 1024 * 1024 + 1);
    const oversizedOcr = Buffer.alloc(10 * 1024 * 1024 + 1);

    await expect(normalizeAvatarImage(oversizedAvatar)).rejects.toThrow(/too large/i);
    await expect(normalizeOcrImage(oversizedOcr)).rejects.toThrow(/too large/i);
  });

  it("rejects non-image buffers", async () => {
    const garbage = Buffer.alloc(200, 0x41);

    await expect(normalizeAvatarImage(garbage)).rejects.toThrow(/valid image/i);
    await expect(normalizeOcrImage(garbage)).rejects.toThrow(/valid image/i);
  });
});
