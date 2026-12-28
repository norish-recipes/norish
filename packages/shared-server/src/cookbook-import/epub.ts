import path from "node:path";
import * as cheerio from "cheerio";
import JSZip from "jszip";

import type { ParsedContentUnit, ParsedCookbook, ParsedImageAsset } from "./types";
import { normalizeBookImage } from "./images";

type CheerioSelection = ReturnType<cheerio.CheerioAPI>;

export class DRMProtectedCookbookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DRMProtectedCookbookError";
  }
}

function normPosix(p: string): string {
  return path.posix.normalize(p.replaceAll("\\", "/")).replace(/^\//, "");
}

function resolveHref(baseHref: string, relSrc: string): string {
  const clean = relSrc.split("#")[0]?.split("?")[0] ?? relSrc;
  const decoded = decodeURIComponent(clean);
  const baseDir = path.posix.dirname(baseHref);

  return normPosix(path.posix.join(baseDir === "." ? "" : baseDir, decoded));
}

function cleanText($el: CheerioSelection): string {
  $el.find("script, style").remove();
  $el.find("br").replaceWith("\n");
  $el.find("p, div, h1, h2, h3, h4, h5, h6, li, tr, figcaption, blockquote").each((_i, node) => {
    const el = $el.find(node);

    el.append("\n");
  });
  const raw = $el.text();

  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function extractPageNumber($el: CheerioSelection): number | undefined {
  const pb = $el.find('[role="doc-pagebreak"]').first();

  if (!pb.length) return undefined;
  const label = (pb.attr("aria-label") ?? pb.text()).trim();

  if (/^\d+$/.test(label)) return Number.parseInt(label, 10);

  return undefined;
}

/**
 * Unpack an unencrypted EPUB into ordered content units and filtered images.
 * Splits multi-`<section>`/`<article>` chapters while preserving adjacent `<figure>`
 * dish photos and `doc-pagebreak` page numbers.
 */
export async function parseEpubBuffer(buffer: Buffer, fileName: string): Promise<ParsedCookbook> {
  const zip = await JSZip.loadAsync(buffer);

  // 1. Reject DRM-encrypted EPUBs
  if (zip.file("META-INF/rights.xml")) {
    throw new DRMProtectedCookbookError("DRM-protected EPUB files are not supported.");
  }

  const encryptionFile = zip.file("META-INF/encryption.xml");

  if (encryptionFile) {
    const encXml = await encryptionFile.async("string");
    const isFontManglingOnly =
      encXml.includes("idpf.org/2008/embedding") || encXml.toLowerCase().includes("embedding");

    if (encXml.includes("EncryptedData") && !isFontManglingOnly) {
      throw new DRMProtectedCookbookError("DRM-encrypted EPUB files are not supported.");
    }
  }

  // 2. Locate OPF package document via META-INF/container.xml
  const containerFile = zip.file("META-INF/container.xml");

  if (!containerFile) {
    throw new Error("Invalid EPUB: missing META-INF/container.xml.");
  }

  const containerXml = await containerFile.async("string");
  const $container = cheerio.load(containerXml, { xmlMode: true });
  const rootfilePath = $container("rootfile").first().attr("full-path");

  if (!rootfilePath) {
    throw new Error("Invalid EPUB: missing OPF rootfile path.");
  }

  const opfPath = normPosix(rootfilePath);
  const opfFile = zip.file(opfPath);

  if (!opfFile) {
    throw new Error(`Invalid EPUB: OPF document not found at ${opfPath}.`);
  }

  const opfXml = await opfFile.async("string");
  const $opf = cheerio.load(opfXml, { xmlMode: true });
  const opfDir = path.posix.dirname(opfPath);

  const title =
    $opf("metadata dc\\:title, metadata title").first().text().trim() ||
    fileName.replace(/\.epub$/i, "");
  const author = $opf("metadata dc\\:creator, metadata creator").first().text().trim() || undefined;

  // 3. Build manifest map
  interface ManifestItem {
    id: string;
    href: string;
    mediaType: string;
    properties: string;
  }
  const manifestById = new Map<string, ManifestItem>();
  let coverId = $opf('metadata meta[name="cover"]').first().attr("content") ?? "";

  $opf("manifest item").each((_idx, el) => {
    const $item = $opf(el);
    const id = $item.attr("id") ?? "";
    const rawHref = $item.attr("href") ?? "";
    const mediaType = $item.attr("media-type") ?? "";
    const properties = $item.attr("properties") ?? "";

    if (!id || !rawHref) return;
    const href = normPosix(
      path.posix.join(opfDir === "." ? "" : opfDir, decodeURIComponent(rawHref))
    );

    manifestById.set(id, { id, href, mediaType, properties });
    if (!coverId && properties.split(/\s+/).includes("cover-image")) {
      coverId = id;
    }
  });

  // 4. Extract & normalize all images (cover + dish photos)
  const imagesByRef = new Map<string, ParsedImageAsset>();
  let coverImage: ParsedImageAsset | undefined;
  let excludedOrnaments = 0;
  let imgCounter = 0;

  for (const item of manifestById.values()) {
    if (!item.mediaType.startsWith("image/")) continue;
    const zipEntry = zip.file(item.href);

    if (!zipEntry) continue;
    const isCover =
      item.id === coverId ||
      (!coverId && path.posix.basename(item.href).toLowerCase().includes("cover"));
    const rawBytes = await zipEntry.async("nodebuffer");
    const norm = await normalizeBookImage(rawBytes, { isCover });

    if (!norm) {
      excludedOrnaments += 1;
      continue;
    }

    imgCounter += 1;
    const id = isCover ? "cover" : `img_${String(imgCounter).padStart(4, "0")}`;
    const asset: ParsedImageAsset = {
      id,
      originalRef: item.href,
      bytes: norm.bytes,
      mimeType: norm.mimeType,
      ext: norm.ext,
      width: norm.width,
      height: norm.height,
      isCover,
    };

    imagesByRef.set(item.href, asset);
    if (isCover && !coverImage) {
      coverImage = asset;
    }
  }

  const findImageForSrc = (baseHref: string, src: string): ParsedImageAsset | undefined => {
    const resolved = resolveHref(baseHref, src);
    const direct = imagesByRef.get(resolved);

    if (direct) return direct;
    const base = path.posix.basename(resolved);

    for (const [ref, asset] of imagesByRef.entries()) {
      if (path.posix.basename(ref) === base) return asset;
    }

    return undefined;
  };

  const extractImgsFromNode = (
    $root: cheerio.CheerioAPI,
    $node: CheerioSelection,
    href: string
  ): string[] => {
    const ids: string[] = [];

    $node.find("img").each((_i, imgEl) => {
      const src = $root(imgEl).attr("src");

      if (!src) return;
      const asset = findImageForSrc(href, src);

      if (asset && !asset.isCover && !ids.includes(asset.id)) {
        ids.push(asset.id);
      }
    });

    return ids;
  };

  // 5. Walk spine in reading order
  const units: ParsedContentUnit[] = [];
  const spineIds: string[] = [];

  $opf("spine itemref").each((_i, el) => {
    const idref = $opf(el).attr("idref");

    if (idref) spineIds.push(idref);
  });

  for (const idref of spineIds) {
    const item = manifestById.get(idref);

    if (!item) continue;
    if (item.properties.split(/\s+/).includes("nav")) continue;
    if (!item.mediaType.includes("html") && !item.mediaType.includes("xml")) continue;

    const entry = zip.file(item.href);

    if (!entry) continue;
    const html = await entry.async("string");
    const $ = cheerio.load(html);
    const $body: CheerioSelection = $("body").length ? $("body") : $.root();
    const chapterTitle =
      $body.find("h1, title").first().text().trim() || path.posix.basename(item.href);

    const directSections = $body.children("section, article");

    if (directSections.length >= 2) {
      let pendingFigureImgs: string[] = [];

      $body.children().each((_idx, child) => {
        const tagName = child.tagName?.toLowerCase();
        const $child = $(child);

        if (tagName === "figure") {
          pendingFigureImgs.push(...extractImgsFromNode($, $child, item.href));

          return;
        }

        if (tagName !== "section" && tagName !== "article") return;

        const secTitle = $child.find("h2, h3, h1").first().text().trim() || chapterTitle;
        const secImgs = Array.from(
          new Set([...pendingFigureImgs, ...extractImgsFromNode($, $child, item.href)])
        );

        pendingFigureImgs = [];

        const page = extractPageNumber($child);
        const text = cleanText($child.clone());

        if (!text) return;

        const secIdAttr = $child.attr("id");
        const unitId = `unit_${String(units.length).padStart(4, "0")}`;

        units.push({
          id: unitId,
          index: units.length,
          sourceRef: secIdAttr ? `${item.href}#${secIdAttr}` : item.href,
          title: secTitle,
          page,
          text,
          imageIds: secImgs,
          charCount: text.length,
          isScannedCandidate: false,
        });
      });

      continue;
    }

    const heading = $body.find("h1, h2, h3, title").first().text().trim();
    const page = extractPageNumber($body);
    const imageIds = extractImgsFromNode($, $body, item.href);
    const text = cleanText($body.clone());
    const firstLine = text.split("\n")[0]?.slice(0, 120) ?? "";
    const unitId = `unit_${String(units.length).padStart(4, "0")}`;

    units.push({
      id: unitId,
      index: units.length,
      sourceRef: item.href,
      title: heading || firstLine || path.posix.basename(item.href),
      page,
      text,
      imageIds,
      charCount: text.length,
      isScannedCandidate: false,
    });
  }

  return {
    format: "epub",
    title,
    author,
    coverImage,
    images: Array.from(imagesByRef.values()),
    excludedOrnaments,
    scannedPages: [],
    units,
  };
}
