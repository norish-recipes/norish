import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod";

import { measurementSystemEnum, recipes } from "@norish/db-schema/schema";

import { primaryRecipeImage } from "../../lib/recipe-media";
import { YOUTUBE_VIDEO_ID_RE } from "../../lib/youtube";
import { ExtraNutrientsSchema } from "../nutrients";
import { CuisineSummarySchema } from "./cuisine";
import { StoredCategoryNameSchema } from "./list-entry";
import { RecipeImagesArraySchema, RecipeImageSchema } from "./recipe-images";
import {
  RecipeIngredientInputBaseSchema,
  RecipeIngredientInputSchema,
  RecipeIngredientsWithIdSchema,
} from "./recipe-ingredients";
import { RecipeVideosArraySchema, RecipeVideoSchema } from "./recipe-videos";
import { StepOutputSchema, StepStepSchema } from "./steps";
import { TagNameSchema, TagSummarySchema } from "./tag";

/** A Category name as a write or filter takes it: trimmed, inner whitespace collapsed (ADR-0040);
 * only a new entry is bounded. */
export const recipeCategorySchema = StoredCategoryNameSchema;

// The stored nutrients beyond the four, by the catalogue's keys rather than as any JSON.
const nutritionExtras = ExtraNutrientsSchema.nullish();

// A recipe's YouTube video, as its bare id (ADR-0046). The editors turn a
// pasted link into the id before sending; null clears it.
const youtubeVideoId = z.string().regex(YOUTUBE_VIDEO_ID_RE).nullish();

const RecipeSelectBaseSchema = createSelectSchema(recipes).extend({ nutritionExtras });
export const RecipeInsertBaseSchema = createInsertSchema(recipes)
  .omit({
    id: true,
    updatedAt: true,
    createdAt: true,
    userId: true, // set from session server-side
    householdId: true, // the Owner's, set by the database
  })
  .extend({ nutritionExtras, youtubeVideoId });
const RecipeUpdateBaseSchema = createUpdateSchema(recipes)
  .omit({ householdId: true })
  .extend({ nutritionExtras, youtubeVideoId });

export const AuthorSchema = z
  .object({
    id: z.string(),
    name: z.string().nullable().optional(),
    image: z.string().nullable().optional(),
    version: z.number().int().positive(),
  })
  .optional();

export const RecipeDashboardSchema = RecipeSelectBaseSchema.omit({
  systemUsed: true,
  originalSystem: true,
  fat: true,
  carbs: true,
  protein: true,
  // The dashboard carries the origin country code, and only that: it flies
  // the flag beside each recipe's name. The written name, the region, and
  // the note have nothing to show at that size, so they stay behind the
  // full recipe.
  originCountryName: true,
  originRegion: true,
  provenanceNote: true,
  // The Dish Colour tints recipe pages only (ADR-0023); the library never
  // tints, so the dashboard has no use for it.
  dishColor: true,
  // The YouTube video plays in the recipe hero only; a library card shows the photo.
  youtubeVideoId: true,
}).extend({
  // The resolved primary image: the first gallery image.
  image: z.string().nullable(),
  tags: z.array(TagSummarySchema).default([]),
  categories: z.array(z.string()).default([]),
  author: AuthorSchema,
  averageRating: z.number().nullable().optional(),
  ratingCount: z.number().optional(),
  pantryCoverage: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "Share of the recipe's ingredient lines the household's pantry covers, 0 to 1. Only lists filtered to the pantry in the app carry it."
    ),
});

/**
 * Every key the dashboard projection carries, straight from the schema. The
 * realtime echo merge and the dashboard card's memo comparator both walk this
 * list, so a field added to RecipeDashboardSchema reaches cached lists and
 * re-renders automatically — the hand-copied allowlists this replaces drifted
 * (originCountry never made it in).
 */
export const RECIPE_DASHBOARD_KEYS = Object.keys(RecipeDashboardSchema.shape) as ReadonlyArray<
  keyof z.output<typeof RecipeDashboardSchema>
>;

/**
 * Patch a cached dashboard recipe from a full-recipe realtime echo. Only keys
 * the echo actually carries are copied: the full recipe does not compute the
 * dashboard-only aggregates (averageRating, ratingCount), and overwriting
 * them with undefined would wipe live values off the cards.
 *
 * The dashboard's `image` is the resolved primary, the first gallery image,
 * so it is derived from the echo's gallery rather than copied.
 */
export function patchDashboardRecipeFromFull(
  dashboardRecipe: z.output<typeof RecipeDashboardSchema>,
  fullRecipe: z.output<typeof FullRecipeSchema>
): z.output<typeof RecipeDashboardSchema> {
  const patched: Record<string, unknown> = { ...dashboardRecipe };
  const echo = fullRecipe as Record<string, unknown>;

  for (const key of RECIPE_DASHBOARD_KEYS) {
    if (key in echo) {
      patched[key] = echo[key];
    }
  }

  if ("images" in echo) {
    patched.image = primaryRecipeImage(fullRecipe);
  }

  return patched as z.output<typeof RecipeDashboardSchema>;
}

/**
 * The language model's per-serving estimate of the lines a worked-out total
 * could not count, one share per line under its key (ADR-0039). Derived, not
 * supplied: a reader's worked-out total adds the share of each line still
 * left out for them, and it never travels in an archive.
 */
export const RecipeNutritionEstimateSchema = z.object({
  lines: z.array(
    z.object({
      key: z.string(),
      calories: z.number(),
      fat: z.number(),
      carbs: z.number(),
      protein: z.number(),
      // The other nutrients the model estimated for the line; dropped by an
      // undeclared key, they would never reach the page.
      extras: ExtraNutrientsSchema.optional(),
      combined: z.boolean().optional(),
    })
  ),
});

export const FullRecipeSchema = RecipeSelectBaseSchema.extend({
  recipeIngredients: z.array(RecipeIngredientsWithIdSchema),
  steps: z.array(StepOutputSchema).default([]),
  tags: z.array(TagSummarySchema).default([]),
  // Recipe Provenance travels with the recipe, which is why an Offline reader
  // sees exactly what a Live one does and no separate warming is needed.
  cuisines: z.array(CuisineSummarySchema).default([]),
  categories: z.array(z.string()).default([]),
  author: AuthorSchema,
  images: RecipeImagesArraySchema.default([]),
  videos: RecipeVideosArraySchema.default([]),
  nutritionEstimate: RecipeNutritionEstimateSchema.nullable().optional(),
});

export const FullRecipeInsertSchema = RecipeInsertBaseSchema.extend({
  // A client-made id, in the database's spelling so its media folder matches.
  id: z.uuid().toLowerCase().optional(),
  recipeIngredients: z.array(RecipeIngredientInputSchema).default([]),
  tags: z.array(TagNameSchema).default([]),
  // Vocabulary row ids, as the recipe form sends them. Names would reintroduce
  // the create-on-write behaviour the vocabulary exists to prevent.
  cuisines: z.array(z.uuid()).default([]),
  categories: z.array(recipeCategorySchema).default([]),
  steps: z.array(StepStepSchema).default([]),
  images: z.array(RecipeImageSchema).max(10).default([]),
  videos: z.array(RecipeVideoSchema).default([]),
});

export const FullRecipeUpdateSchema = RecipeUpdateBaseSchema.extend({
  recipeIngredients: z.array(RecipeIngredientInputBaseSchema.partial()).optional(),
  tags: z.array(TagNameSchema).optional(),
  // Cuisines are picked from the vocabulary rather than typed, so an editor
  // sends ids. Passing an empty array clears them; omitting leaves them alone.
  cuisines: z.array(z.uuid()).optional(),
  categories: z.array(recipeCategorySchema).optional(),
  steps: z.array(StepStepSchema).optional(),
  images: z.array(RecipeImageSchema).max(10).optional(),
  videos: z.array(RecipeVideoSchema).optional(),
});

export const measurementSystems = measurementSystemEnum.enumValues;

// tRPC input schemas
/** The longest text `library.suggest` takes; each word adds `like` clauses to its query. */
export const SUGGEST_TEXT_MAX = 200;

export const RecipeListInputSchema = z.object({
  cursor: z
    .number()
    .int()
    .nonnegative()
    .default(0)
    .describe("Zero-based pagination offset. Defaults to 0."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .default(50)
    .describe("Maximum number of recipes to return. Defaults to 50."),
  search: z.string().optional().describe("Optional free-text search term."),
  searchFields: z
    .array(z.enum(["title", "description", "ingredients", "steps", "tags"]))
    .default(["title", "ingredients"])
    .describe("Fields searched when `search` is provided. Defaults to `title` and `ingredients`."),
  tags: z.array(z.string()).optional().describe("Optional tag filter."),
  categories: z.array(recipeCategorySchema).optional().describe("Optional meal category filter."),
  filterMode: z
    .enum(["AND", "OR"])
    .default("OR")
    .describe("How multi-value filters are combined. Defaults to `OR`."),
  sortMode: z
    .enum(["titleAsc", "titleDesc", "dateAsc", "dateDesc", "none"])
    .default("dateDesc")
    .describe("Sort order for the returned recipes. Defaults to `dateDesc`."),
  minRating: z.number().min(1).max(5).optional().describe("Optional minimum recipe rating."),
  maxCookingTime: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Optional maximum cooking time in minutes."),
  usable: z
    .boolean()
    .optional()
    .describe(
      "Only recipes the caller may plan, favourite or file, leaving out those it only sees through a Household Share."
    ),
});

export const RecipeListResultSchema = z.object({
  recipes: z.array(RecipeDashboardSchema),
  total: z.number().int().nonnegative(),
  nextCursor: z.number().int().nonnegative().nullable(),
});

export const RecipeGetInputSchema = z.object({
  id: z.uuid(),
});

export const RecipeDeleteInputSchema = z.object({
  /** Each recipe with the version the reader saw; one edited since is kept. */
  recipes: z.array(z.object({ id: z.uuid(), version: z.number().int().positive() })).min(1),
});

export const RecipeImportInputSchema = z.object({
  // "www.site.com/recipe" names a page as well as a full link does, so a missing scheme is filled
  // in. Only a web page is accepted, passed on as parsed, so the host checked is the host fetched.
  url: z
    .string()
    .trim()
    .transform((url) => (/^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`))
    .pipe(z.url({ protocol: /^https?$/, normalize: true })),
});

export const RecipeConvertInputSchema = z.object({
  recipeId: z.uuid(),
  targetSystem: z.enum(["metric", "us"]),
  version: z.number().int().positive(),
  // With AI, the copy in the target system is written again by the language
  // model; without, an existing copy is switched to and a missing one worked
  // out from the unit table and the ingredient catalogue.
  withAI: z.boolean().default(false),
});

export const RecipeUpdateInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  data: FullRecipeUpdateSchema,
});

// Image import schemas
export const OcrImportFileSchema = z.object({
  data: z.string(), // base64 encoded
  mimeType: z.string(),
  filename: z.string(),
});

export const RecipeImageImportInputSchema = z.object({
  files: z.array(OcrImportFileSchema).min(1).max(10),
});

/**
 * The outcome of asking to import a URL.
 *
 * A URL you already hold is not a failure — it is the answer "you have this
 * one already", and `exists` carries the recipe's own id, so the caller can
 * offer to open it rather than report a conflict. `queued` carries the id the
 * job it just enqueued will fill in.
 */
export const RecipeImportResultSchema = z.object({
  recipeId: z.uuid(),
  status: z.enum(["queued", "exists"]),
  recipe: RecipeDashboardSchema.nullable().optional(),
  statusUrl: z.string().optional().describe("Relative URL to check the status of this import job"),
});

export const RecipeImportStatusInputSchema = z.object({
  recipeId: z.uuid().describe("The recipe ID assigned to the import job"),
  wait: z.coerce
    .number()
    .int()
    .min(0)
    .max(60)
    .optional()
    .describe("Optional seconds to wait (long-polling) for the job to complete or fail (max 60)"),
});

export const RecipeImportStatusSchema = z.object({
  recipeId: z.uuid().describe("The recipe ID assigned to the import"),
  url: z.string().optional().describe("Source URL of the recipe being imported"),
  status: z
    .enum(["waiting", "active", "completed", "failed"])
    .describe("Current processing status of the import job"),
  step: z
    .string()
    .nullable()
    .optional()
    .describe("Current step being executed (e.g. dedupe-check, parsing, saving)"),
  error: z.string().nullable().optional().describe("Error message if the import failed"),
  recipe: RecipeDashboardSchema.nullable().optional().describe("Recipe data if import completed"),
});
