import type { Job } from "bullmq";

import type {
  RecipeEnrichmentKind,
  RecipeEnrichmentOrigin,
} from "@norish/shared/lib/recipe-enrichment";

export interface RecipeImportJobData {
  url: string;
  recipeId: string;
  userId: string;
  /** The importer's household when queued, for the duplicate key only: the job reads it afresh. */
  householdId: string;
  forceAI?: boolean;
}

export type AddImportJobResult =
  | { status: "queued"; job: Job<RecipeImportJobData> }
  | { status: "exists"; existingRecipeId: string }
  | { status: "duplicate"; existingJobId: string };

export type CaldavSyncOperation = "sync" | "delete";

export interface CaldavSyncJobData {
  userId: string;
  itemId: string;
  itemType: "recipe" | "note";
  plannedItemId: string | null;
  eventTitle: string;
  date: string;
  slot: string;
  recipeId?: string;
  operation: CaldavSyncOperation;
  caldavServerUrl: string;
}

export interface ImageImportFile {
  data: string;
  mimeType: string;
  filename: string;
}

export interface ImageImportJobData {
  recipeId: string;
  userId: string;
  files: ImageImportFile[];
}

export type AddImageImportJobResult =
  | { status: "queued"; job: Job<ImageImportJobData> }
  | { status: "duplicate"; existingJobId: string };

export interface PasteImportJobData {
  batchId: string;
  recipeIds: string[];
  userId: string;
  text: string;
  forceAI?: boolean;
  structuredRecipes?: StructuredPasteImportRecipe[];
}

export interface StructuredPasteImportRecipe {
  recipeId: string;
  recipe: import("@norish/shared/contracts").FullRecipeInsertDTO;
  importedRating: number | null;
}

export interface PasteImportJobResult {
  recipeIds: string[];
}

export type AddPasteImportJobResult =
  | { status: "queued"; job: Job<PasteImportJobData, PasteImportJobResult> }
  | { status: "duplicate"; existingJobId: string };

export interface CookbookImportJobData {
  sessionId: string;
  userId: string;
  selectedSectionIds: string[];
  cookbookTitle?: string;
  createCookbook: boolean;
}

export interface CookbookImportJobResult {
  recipeIds: string[];
  cookbookId?: string;
  imported: number;
  skipped: number;
  failed: number;
}

export type AddCookbookImportJobResult =
  | { status: "queued"; job: Job<CookbookImportJobData, CookbookImportJobResult> }
  | { status: "duplicate"; existingJobId: string };

/**
 * One job shape for every Recipe Enrichment kind.
 *
 * The queues stay independent so a slow kind cannot serialize the others, but
 * they share this contract because clients need one lifecycle story, not one
 * per kind.
 */
export interface RecipeEnrichmentJobData {
  recipeId: string;
  /** Unique per accepted enrollment. */
  runId: string;
  /** Valkey-allocated ordering token. */
  runSequence: number;
  kind: RecipeEnrichmentKind;
  userId: string;
  householdId: string;
  origin: RecipeEnrichmentOrigin;
  /** Set for manual runs only, so a terminal failure reaches the requester alone. */
  requestedByUserId?: string;
  /**
   * An administrator's bulk refresh: this run's write replaces Supplied Recipe
   * Data instead of deferring to it. Absent on every ordinary run, including
   * every automatic enrollment a new recipe triggers.
   */
  replaceExisting?: boolean;
}

/** An administrator's Enrich All: who asked, and whether the sweep overwrites what is stored. */
export interface EnrichAllJobData {
  userId: string;
  householdId: string;
  replaceExisting: boolean;
}

/** An enrollment as it is asked for; the producer gives it its run identity. */
export type RecipeEnrichmentJobInput = Omit<RecipeEnrichmentJobData, "runId" | "runSequence">;

/**
 * One job of the always-on `storeLookup` queue. A match job answers "what does
 * this grocery name mean at this shop"; a refresh job re-reads Shelf Prices
 * that have gone stale. Match jobs carry the higher priority: a user's new
 * grocery jumps a stale batch.
 */
export type StoreLookupJobData =
  | {
      kind: "match";
      storeId: string;
      /** The Ingredient asked about, which the answer is filed under (ADR-0037). */
      ingredientId: string;
      /** The grocery that asked: the answer goes under the food it names when the job runs. */
      groceryId: string;
      /** The grocery's name as the list shows it: what the shop is searched for. */
      name: string;
    }
  | { kind: "refresh"; storeId: string; productIds: string[] };

/** Drawing these foods' Ingredient Icons, for a mint's pass or Fill gaps, a step per food. */
export interface IngredientIconsJobData {
  /** The foods, by id and by name, so the job monitor reads "uien" rather than an id. */
  ingredients: Array<{ id: string; name: string }>;
}

/** AI filling these foods' gaps (Fill Gaps), by id and by name, and which gaps it fills. */
export interface IngredientFillJobData {
  ingredients: Array<{ id: string; name: string }>;
  asked: { nutrition: boolean; conversions: boolean };
}

/**
 * The AI pass over these foods (ADR-0037), queued after a mint or by Clean up catalogue, by id and
 * by name, so the job monitor reads "uitjes" rather than an id.
 */
export interface IngredientReviewJobData {
  ingredients: Array<{ id: string; name: string }>;
  /** A Clean up over the whole catalogue: decisions and undos overridden, seeded spellings checked. */
  wholeCatalogue?: true;
}
