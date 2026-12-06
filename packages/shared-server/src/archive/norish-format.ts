import { z } from "zod";

import { knownExtras } from "@norish/shared/contracts/nutrients";
import {
  FullRecipeInsertSchema,
  RecipeIngredientInputSchema,
  RecipeIngredientsSelectBaseSchema,
} from "@norish/shared/contracts/zod";

/**
 * The Recipe Archive format (`.norishrecipes`): a plain zip with a root
 * manifest and one folder per recipe, keyed by the exporting instance's
 * recipe id, each holding `recipe.json` and that recipe's media.
 *
 * These shapes are the portability contract.
 */
export const NORISH_ARCHIVE_FORMAT = "norish-recipes";
export const NORISH_ARCHIVE_FORMAT_VERSION = 1;

/** How this release stores ingredient lines: the unit apart from the name (0.28). An archive
 * without it comes from an older release, and its lines are read through `fromOlderRelease`. */
export const NORISH_ARCHIVE_LINE_FORMAT = 2;
export const NORISH_ARCHIVE_MANIFEST_FILE = "manifest.json";
export const NORISH_ARCHIVE_RECIPE_FILE = "recipe.json";
export const NORISH_ARCHIVE_EXTENSION = ".norishrecipes";

/**
 * Media lives in one subfolder per kind inside the recipe's own folder.
 * Both sides of the format read this: the writer places files here, the
 * parser accepts references only from here.
 */
export const NORISH_ARCHIVE_MEDIA_DIRS = {
  images: "images",
  steps: "steps",
  videos: "videos",
} as const;

/**
 * A media reference inside a recipe folder: `<kind>/<filename>`, nothing
 * deeper. Derived from the directory names above so the two can never drift.
 */
export const NORISH_ARCHIVE_MEDIA_PATH = new RegExp(
  `^(${Object.values(NORISH_ARCHIVE_MEDIA_DIRS).join("|")})/[^/\\\\]+$`
);

/** A reference that points off the archive entirely and travels unchanged. */
export const EXTERNAL_MEDIA_URL = /^https?:\/\//i;

export const NorishManifestSchema = z.object({
  format: z.literal(NORISH_ARCHIVE_FORMAT),
  formatVersion: z.number().int().positive(),
  /** ISO-8601 timestamp of the export */
  exportedAt: z.string(),
  /** Attribution for the export as a whole — display data only, never account data */
  exporter: z.object({
    name: z.string().nullable(),
    origin: z.string(),
  }),
  recipeCount: z.number().int().nonnegative(),
  /** `NORISH_ARCHIVE_LINE_FORMAT` of the release that wrote it (added within version 1). */
  lineFormat: z.number().int().positive().optional(),
});

export type NorishManifest = z.output<typeof NorishManifestSchema>;

/**
 * `recipe.json`: a superset of the importer's canonical insert shape, with
 * three export-only deviations:
 *
 * - `cuisines` carries vocabulary *names*, not instance-local row ids — an
 *   importing instance attaches only names its own curated vocabulary
 *   already knows (matched case-insensitively) and visibly drops the rest.
 * - media fields (`image`, `images`, `videos`, step `images`) are relative
 *   paths into the recipe's folder inside the archive, not web paths.
 * - extra fields ride along: the author's display name (attribution only —
 *   ownership never transfers), the exporter's own rating and favourite
 *   mark, and the titles of the cookbooks the exporter can see that hold the
 *   recipe (added within version 1, so an older importer ignores them).
 *
 * `nutritionExtras` (added within version 1) is the canonical field: an older
 * importer drops it, and an older archive leaves it unset.
 *
 * Ingredient references likewise travel by name: `ingredientId` is
 * instance-local, so the writer nulls it and fills `ingredientName`. A line's
 * `foods` are its foods' spellings in order, with their `joined` (added within
 * version 1: a line without them is read from its text).
 */
export const NorishArchiveRecipeSchema = FullRecipeInsertSchema.omit({
  // Archive ids are folder keys only; the importer mints fresh ids.
  id: true,
  cuisines: true,
  // The Dish Colour is derived from the image, not supplied with the recipe
  // (ADR-0023): it never travels in an archive, and a hand-edited value in
  // recipe.json is stripped here — the receiving instance extracts its own.
  dishColor: true,
}).extend({
  // The hero: the recipe's primary gallery image, kept in the archive format
  // (ADR-0022) though recipes no longer store a single image.
  image: z.string().nullable().optional(),
  recipeIngredients: z
    .array(
      RecipeIngredientInputSchema.safeExtend({
        foods: z.array(z.string()).optional(),
        joined: RecipeIngredientsSelectBaseSchema.shape.joined.optional(),
      })
    )
    .default([]),
  cuisines: z.array(z.string()).default([]),
  // A newer instance may know more nutrients: keep the ones this one stores.
  nutritionExtras: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((extras) => {
      const known = extras && knownExtras(extras);

      return known && Object.keys(known).length === 0 ? null : known;
    }),
  authorName: z.string().nullable().optional(),
  rating: z.number().int().min(1).max(5).optional(),
  favorite: z.boolean().optional(),
  cookbooks: z.array(z.string()).default([]),
});

export type NorishArchiveRecipe = z.input<typeof NorishArchiveRecipeSchema>;
