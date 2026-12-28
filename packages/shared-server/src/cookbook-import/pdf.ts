import type { ParsedContentUnit, ParsedCookbook } from "./types";

const SCANNED_PAGE_MIN_CHARS = 30;

/**
 * Extract native text and metadata per page from a PDF buffer using pdfjs-dist
 * (pure JS legacy build — no native canvas binary required).
 */
export async function parsePdfBuffer(buffer: Buffer, fileName: string): Promise<ParsedCookbook> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });

  const doc = await loadingTask.promise;

  try {
    const metaResult = await doc.getMetadata().catch(() => null);
    const info = (metaResult?.info ?? {}) as Record<string, unknown>;
    const rawTitle = typeof info.Title === "string" ? info.Title.trim() : "";
    const rawAuthor = typeof info.Author === "string" ? info.Author.trim() : "";
    const title = rawTitle || fileName.replace(/\.pdf$/i, "");
    const author = rawAuthor || undefined;

    const units: ParsedContentUnit[] = [];
    const scannedPages: number[] = [];

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = "";

      for (const item of textContent.items) {
        if (!("str" in item)) continue;
        const str = item.str;

        currentLine += str;
        if ("hasEOL" in item && item.hasEOL) {
          const trimmed = currentLine.trim();

          if (trimmed) lines.push(trimmed);
          currentLine = "";
        }
      }

      if (currentLine.trim()) lines.push(currentLine.trim());

      const text = lines.join("\n");
      const isScanned = text.length < SCANNED_PAGE_MIN_CHARS;

      if (isScanned) scannedPages.push(pageNum);

      const firstLine = lines[0]?.slice(0, 120) ?? `Page ${pageNum}`;

      units.push({
        id: `page_${String(pageNum).padStart(4, "0")}`,
        index: pageNum - 1,
        sourceRef: `page:${pageNum}`,
        title: firstLine,
        page: pageNum,
        text,
        imageIds: [],
        charCount: text.length,
        isScannedCandidate: isScanned,
      });
    }

    return {
      format: "pdf",
      title,
      author,
      images: [],
      excludedOrnaments: 0,
      scannedPages,
      units,
    };
  } finally {
    await loadingTask.destroy();
  }
}
