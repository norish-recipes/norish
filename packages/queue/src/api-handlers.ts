import type {
  ProductReading,
  SearchAddressCheck,
  Slot,
  StoreCandidate,
} from "@norish/shared/contracts";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts/dto/recipe";
import type { SiteAuthTokenDecryptedDto } from "@norish/shared/contracts/dto/site-auth-tokens";

import type { ImageImportFile } from "./contracts/job-types";

export interface QueueParseRecipeResult {
  recipe: FullRecipeInsertDTO;
  usedAI: boolean;
  /** Import triage scored the kept structured parse as incomplete */
  incomplete?: boolean;
  /** Why the Python parser came up empty when AI extraction stood in for it */
  parserDiagnostics?: Record<string, unknown>;
}

export interface QueueSyncResult {
  uid: string;
  isNew: boolean;
}

export interface QueueMediaCleanupResult {
  deleted: number;
  errors: number;
}

/**
 * The api-layer operations the queue workers call without importing
 * `@norish/api` — extraction and parsing are import-pipeline features, and
 * CalDAV sync and media cleanup are server concerns. Recipe Enrichment is
 * deliberately absent: those features live in `@norish/shared-server`, which
 * the queue imports directly.
 */
export interface QueueApiHandlers {
  extractRecipeNodesFromJsonValue(input: unknown): Record<string, unknown>[];
  normalizeRecipeFromJson(
    json: unknown,
    recipeId: string,
    householdCategories: readonly string[]
  ): Promise<FullRecipeInsertDTO | null>;
  parseCategories(
    recipeCategory: unknown,
    householdCategories: readonly string[]
  ): { categories: string[]; tags: string[] };
  parseTags(keywords: unknown): { name: string }[];
  extractRecipeWithAI(
    source: string,
    recipeId: string,
    options: {
      url?: string;
      jsonLd?: Record<string, unknown>[];
      householdCategories: readonly string[];
    }
  ): Promise<FullRecipeInsertDTO>;
  parseRecipeFromUrl(
    url: string,
    recipeId: string,
    options: {
      forceAI?: boolean;
      tokens?: SiteAuthTokenDecryptedDto[];
      householdCategories: readonly string[];
    }
  ): Promise<QueueParseRecipeResult>;
  /**
   * The importing person's Import Adjustments applied to a parsed recipe
   * before it is saved; never throws, falling back to the recipe as parsed.
   */
  adjustImportedRecipe(recipe: FullRecipeInsertDTO, userId: string): Promise<FullRecipeInsertDTO>;
  extractRecipeFromImages(
    recipeId: string,
    files: ImageImportFile[],
    householdCategories: readonly string[]
  ): Promise<FullRecipeInsertDTO>;
  syncPlannedItem(
    userId: string,
    itemId: string,
    eventTitle: string,
    date: string,
    slot: Slot,
    recipeId?: string
  ): Promise<QueueSyncResult>;
  deletePlannedItem(userId: string, itemId: string): Promise<void>;
  truncateErrorMessage(error: string): string;
  cleanupOrphanedImages(): Promise<QueueMediaCleanupResult>;
  cleanupOrphanedAvatars(): Promise<QueueMediaCleanupResult>;
  cleanupOrphanedStepImages(): Promise<QueueMediaCleanupResult>;
  cleanupOldTempFiles(maxAgeMs?: number): Promise<void>;
  /** The Search Address a shop's own homepage states, or nothing. */
  discoverSearchAddress(website: string): Promise<string | null>;
  /** Whether a Search Address works, asked with the user's own term. */
  verifySearchAddress(searchAddress: string, term: string | null): Promise<SearchAddressCheck>;
  /**
   * One Store Visit: a plain fetch, and the Page Renderers only when that is turned away.
   * The `url` handed back is the address the shop answered from, which is what
   * the page must be read against.
   */
  fetchStorePage(
    url: string,
    isEmptyHanded?: (html: string, url: string) => boolean
  ): Promise<{ html: string; url: string; rendered: boolean }>;
  /** The products a results page offers, priced and unpriced alike. */
  readSearchResults(html: string, baseUrl: string): StoreCandidate[];
  /** The authoritative Shelf Price a product page states. */
  readProduct(html: string, url: string): ProductReading | null;
}

const globalForQueueApiHandlers = globalThis as typeof globalThis & {
  __norishQueueApiHandlers__?: Partial<QueueApiHandlers>;
};

function getRegisteredHandlers(): Partial<QueueApiHandlers> {
  if (!globalForQueueApiHandlers.__norishQueueApiHandlers__) {
    globalForQueueApiHandlers.__norishQueueApiHandlers__ = {};
  }

  return globalForQueueApiHandlers.__norishQueueApiHandlers__;
}

export function registerQueueApiHandlers(handlers: Partial<QueueApiHandlers>): void {
  globalForQueueApiHandlers.__norishQueueApiHandlers__ = {
    ...getRegisteredHandlers(),
    ...handlers,
  };
}

export function requireQueueApiHandler<K extends keyof QueueApiHandlers>(
  name: K
): QueueApiHandlers[K] {
  const handler = getRegisteredHandlers()[name];

  if (!handler) {
    throw new Error(`Queue API handler not registered: ${String(name)}`);
  }

  return handler as QueueApiHandlers[K];
}

export function resetQueueApiHandlersForTests(): void {
  globalForQueueApiHandlers.__norishQueueApiHandlers__ = {};
}
