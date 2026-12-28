import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { CookbookImportPreview, CookbookSectionKind } from "@norish/shared/contracts";

import type { ParsedCookbook, ParsedImageAsset, StagedCookbookMeta } from "./types";

const SESSION_ROOT = path.join(os.tmpdir(), "norish-cookbook-import");
const SESSION_TTL_MS = 30 * 60 * 1000;

const NON_RECIPE_HEADING_RE =
  /^(table of contents|contents|foreword|preface|introduction|acknowledg(e)?ments|index|bibliography|about the author|copyright|dedication|glossary|conversions|measurement equivalents|metric conversion|cover|title page|recipe notes|basic techniques)$/i;

const RECIPE_SIGNAL_RE =
  /\b(serves|servings|prep(aration)?\s+time|cook(ing)?\s+time|ingredients|method|directions|instructions|tablespoons?|teaspoons?|tbsp|tsp|cups?|grams?|preheat|simmer|bake|roast|whisk)\b/i;

function classifyUnit(unit: ParsedCookbook["units"][number]): {
  kind: CookbookSectionKind;
  selectedByDefault: boolean;
} {
  if (unit.isScannedCandidate) {
    return { kind: "scanned", selectedByDefault: false };
  }

  if (unit.charCount < 120) {
    return { kind: "non_recipe", selectedByDefault: false };
  }

  if (NON_RECIPE_HEADING_RE.test(unit.title.trim())) {
    return { kind: "non_recipe", selectedByDefault: false };
  }

  if (unit.charCount > 12_000 && !RECIPE_SIGNAL_RE.test(unit.text.slice(0, 1500))) {
    return { kind: "non_recipe", selectedByDefault: false };
  }

  if (RECIPE_SIGNAL_RE.test(unit.text)) {
    return { kind: "recipe", selectedByDefault: true };
  }

  return { kind: "non_recipe", selectedByDefault: false };
}

function sessionDir(sessionId: string): string {
  // Restrict to safe UUID characters to prevent path traversal.
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
    throw new Error("Invalid cookbook import session ID.");
  }

  return path.join(SESSION_ROOT, sessionId);
}

/**
 * Associate inline or unclaimed adjacent facing-page dish photos to each recipe unit.
 */
function resolveSectionImages(parsed: ParsedCookbook): Map<string, ParsedImageAsset[]> {
  const imagesById = new Map(parsed.images.map((img) => [img.id, img]));
  const claimed = new Set<string>();
  const result = new Map<string, ParsedImageAsset[]>();

  for (const unit of parsed.units) {
    const matched: ParsedImageAsset[] = [];

    for (const iid of unit.imageIds) {
      const asset = imagesById.get(iid);

      if (asset && !asset.isCover && !matched.includes(asset)) {
        matched.push(asset);
        claimed.add(iid);
      }
    }

    if (matched.length === 0 && unit.charCount >= 120) {
      const neighbors = [parsed.units[unit.index + 1], parsed.units[unit.index - 1]];

      for (const neighbor of neighbors) {
        if (!neighbor || neighbor.charCount >= 200 || neighbor.imageIds.length === 0) continue;

        const unclaimedAssets = neighbor.imageIds
          .filter((iid) => !claimed.has(iid))
          .map((iid) => imagesById.get(iid))
          .filter((a): a is ParsedImageAsset => Boolean(a && !a.isCover));

        if (unclaimedAssets.length > 0) {
          matched.push(...unclaimedAssets);
          for (const a of unclaimedAssets) claimed.add(a.id);
          break;
        }
      }
    }

    result.set(unit.id, matched.slice(0, 10));
  }

  return result;
}

export async function stageCookbookSession(
  parsed: ParsedCookbook,
  fileName: string,
  userId: string
): Promise<CookbookImportPreview> {
  void cleanupExpiredCookbookSessions().catch(() => undefined);

  const sessionId = randomUUID();
  const dir = sessionDir(sessionId);
  const sectionsDir = path.join(dir, "sections");
  const mediaDir = path.join(dir, "media");

  await mkdir(sectionsDir, { recursive: true });
  await mkdir(mediaDir, { recursive: true });

  // Persist cover image if present
  let coverFile: string | undefined;
  let coverDataUrl: string | undefined;

  if (parsed.coverImage) {
    coverFile = `media/cover${parsed.coverImage.ext}`;
    await writeFile(path.join(dir, coverFile), parsed.coverImage.bytes);
    if (parsed.coverImage.bytes.byteLength <= 512 * 1024) {
      coverDataUrl = `data:${parsed.coverImage.mimeType};base64,${parsed.coverImage.bytes.toString("base64")}`;
    }
  }

  // Persist all matched section images once
  const writtenMedia = new Map<string, string>();
  const sectionImagesMap = resolveSectionImages(parsed);

  const stagedSections: StagedCookbookMeta["sections"] = [];

  for (const unit of parsed.units) {
    // Skip pure image-only spacer pages from the user checklist (their images were already paired above).
    if (unit.charCount === 0 && !unit.isScannedCandidate) continue;

    const { kind, selectedByDefault } = classifyUnit(unit);
    const textFile = `sections/${unit.id}.txt`;

    await writeFile(path.join(dir, textFile), unit.text, "utf8");

    const imageFiles: string[] = [];
    const matchedAssets = sectionImagesMap.get(unit.id) ?? [];

    for (const asset of matchedAssets) {
      let rel = writtenMedia.get(asset.id);

      if (!rel) {
        rel = `media/${asset.id}${asset.ext}`;
        await writeFile(path.join(dir, rel), asset.bytes);
        writtenMedia.set(asset.id, rel);
      }

      imageFiles.push(rel);
    }

    stagedSections.push({
      id: unit.id,
      index: unit.index,
      title: unit.title || unit.sourceRef,
      kind,
      charCount: unit.charCount,
      imageCount: imageFiles.length,
      page: unit.page,
      selectedByDefault,
      snippet: unit.text.slice(0, 180).replace(/\s+/g, " "),
      sourceRef: unit.sourceRef,
      imageFiles,
      textFile,
    });
  }

  const meta: StagedCookbookMeta = {
    sessionId,
    userId,
    fileName,
    format: parsed.format,
    title: parsed.title,
    author: parsed.author,
    coverFile,
    createdAt: Date.now(),
    scannedPages: parsed.scannedPages,
    excludedOrnaments: parsed.excludedOrnaments,
    sections: stagedSections,
  };

  await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2), "utf8");

  return {
    sessionId,
    fileName,
    format: parsed.format,
    title: parsed.title,
    author: parsed.author,
    coverDataUrl,
    totalUnits: parsed.units.length,
    scannedPages: parsed.scannedPages,
    excludedOrnaments: parsed.excludedOrnaments,
    sections: stagedSections.map(
      ({ sourceRef: _s, imageFiles: _i, textFile: _t, ...preview }) => preview
    ),
  };
}

export async function loadCookbookSession(
  sessionId: string,
  userId: string
): Promise<StagedCookbookMeta> {
  const dir = sessionDir(sessionId);
  const raw = await readFile(path.join(dir, "meta.json"), "utf8");
  const meta = JSON.parse(raw) as StagedCookbookMeta;

  if (meta.userId !== userId) {
    throw new Error("Cookbook import session not found.");
  }

  return meta;
}

export async function readCookbookSectionText(
  sessionId: string,
  textFile: string
): Promise<string> {
  const dir = sessionDir(sessionId);

  return readFile(path.join(dir, textFile), "utf8");
}

export async function readCookbookMediaBytes(sessionId: string, relPath: string): Promise<Buffer> {
  const dir = sessionDir(sessionId);

  return readFile(path.join(dir, relPath));
}

export async function deleteCookbookSession(sessionId: string): Promise<void> {
  const dir = sessionDir(sessionId);

  await rm(dir, { recursive: true, force: true });
}

export async function cleanupExpiredCookbookSessions(): Promise<void> {
  try {
    const entries = await readdir(SESSION_ROOT);
    const now = Date.now();

    for (const entry of entries) {
      const full = path.join(SESSION_ROOT, entry);
      const info = await stat(full).catch(() => null);

      if (info && now - info.mtimeMs > SESSION_TTL_MS) {
        await rm(full, { recursive: true, force: true });
      }
    }
  } catch {
    // Root directory may not exist yet.
  }
}
