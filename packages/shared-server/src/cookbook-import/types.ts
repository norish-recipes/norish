import type { CookbookImportFormat, CookbookImportSectionPreview } from "@norish/shared/contracts";

export interface ParsedImageAsset {
  id: string;
  originalRef: string;
  bytes: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  ext: ".jpg" | ".png" | ".webp";
  width: number;
  height: number;
  isCover: boolean;
}

export interface ParsedContentUnit {
  id: string;
  index: number;
  sourceRef: string;
  title: string;
  page?: number;
  text: string;
  imageIds: string[];
  charCount: number;
  isScannedCandidate: boolean;
}

export interface ParsedCookbook {
  format: CookbookImportFormat;
  title: string;
  author?: string;
  coverImage?: ParsedImageAsset;
  images: ParsedImageAsset[];
  excludedOrnaments: number;
  scannedPages: number[];
  units: ParsedContentUnit[];
}

export interface StagedCookbookMeta {
  sessionId: string;
  userId: string;
  fileName: string;
  format: CookbookImportFormat;
  title: string;
  author?: string;
  coverFile?: string;
  createdAt: number;
  scannedPages: number[];
  excludedOrnaments: number;
  sections: Array<
    CookbookImportSectionPreview & {
      sourceRef: string;
      imageFiles: string[];
      textFile: string;
    }
  >;
}
