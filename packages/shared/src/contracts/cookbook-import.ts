export type CookbookImportFormat = "epub" | "pdf";

export type CookbookSectionKind = "recipe" | "non_recipe" | "scanned";

export interface CookbookImportSectionPreview {
  id: string;
  index: number;
  title: string;
  kind: CookbookSectionKind;
  charCount: number;
  imageCount: number;
  page?: number;
  selectedByDefault: boolean;
  snippet: string;
}

export interface CookbookImportPreview {
  sessionId: string;
  fileName: string;
  format: CookbookImportFormat;
  title: string;
  author?: string;
  coverDataUrl?: string;
  totalUnits: number;
  scannedPages: number[];
  excludedOrnaments: number;
  sections: CookbookImportSectionPreview[];
}

export interface CookbookImportItemError {
  sectionId: string;
  title: string;
  message: string;
}

export interface CookbookImportProgressPayload {
  sessionId: string;
  current: number;
  total: number;
  imported: number;
  skipped: number;
  errors: CookbookImportItemError[];
  cookbookId?: string;
  cookbookTitle?: string;
  done: boolean;
}
