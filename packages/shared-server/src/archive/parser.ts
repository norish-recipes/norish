import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";

import type { CreateRecipeResult } from "@norish/db/repositories/recipes";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { dashboardRecipe, findExistingRecipe } from "@norish/db";
import { listCategoryNamesForHousehold } from "@norish/db/repositories/categories";
import {
  addRecipeToCookbook,
  createCookbook,
  findOwnCookbookIdByTitle,
} from "@norish/db/repositories/cookbooks";
import { addFavorite } from "@norish/db/repositories/favorites";
import { listEntryRows } from "@norish/db/repositories/list-entries";
import { rateRecipe } from "@norish/db/repositories/ratings";
import { archiveKeepsEmbeddedVideos } from "@norish/shared-server/demo-mode";
import { updateResolvedRecipe } from "@norish/shared-server/ingredients/recipe-lines";
import { serverLogger as log } from "@norish/shared-server/logger";
import { withDishColorForUpdate } from "@norish/shared-server/media/dish-color";
import { createImportedRecipe } from "@norish/shared-server/recipes/imported-recipe";
import { matchImportedTags } from "@norish/shared-server/recipes/imported-tags";
import {
  CookbookSummaryDTO,
  FullRecipeInsertDTO,
  RecipeDashboardDTO,
} from "@norish/shared/contracts";
import { MAX_RECIPE_IMAGES } from "@norish/shared/contracts/zod";
import { entryFold } from "@norish/shared/lib/fold-name";

import { loadArchive } from "./limits";
import {
  detectMealieLegacyArchive,
  extractMealieLegacyImage,
  extractMealieLegacyRecipes,
  parseMealieLegacyRecipeToDTO,
} from "./mealie-legacy-parser";
import {
  buildMealieLookups,
  extractMealieRecipeImage,
  parseMealieArchive,
  parseMealieRecipeToDTO,
} from "./mealie-parser";
import { parseMelaArchive, parseMelaRecipeToDTO } from "./mela-parser";
import {
  detectMyRecipeBoxArchive,
  extractMyRecipeBoxRecipes,
  myRecipeBoxPhotos,
  parseMyRecipeBoxRecipeToDTO,
} from "./myrecipebox-parser";
import {
  assertSupportedNorishArchive,
  assertSupportedNorishFormatVersion,
  countNorishRecipes,
  extractNorishRecipes,
  hasOlderLines,
  isNorishArchive,
  matchCuisineNames,
  parseNorishRecipeToDTO,
  readNorishManifest,
} from "./norish-parser";
import { extractPaprikaRecipes, parsePaprikaRecipeToDTO } from "./paprika-parser";
import {
  countRecipeKeeperRecipes,
  extractRecipeKeeperRecipes,
  parseRecipeKeeperRecipeToDTO,
  readRecipeKeeperHtml,
} from "./recipe-keeper-parser";
import { extractTandoorRecipes, parseTandoorRecipeToDTO } from "./tandoor-parser";

export enum ArchiveFormat {
  NORISH = "norish",
  MELA = "mela",
  MEALIE = "mealie",
  MEALIE_LEGACY = "mealie-legacy",
  TANDOOR = "tandoor",
  PAPRIKA = "paprika",
  RECIPE_KEEPER = "recipe-keeper",
  MYRECIPEBOX = "myrecipebox",
  UNKNOWN = "unknown",
}

export type ImportResult = {
  imported: RecipeDashboardDTO[];
  errors: Array<{ file: string; error: string }>; // keep going on partial failures
  /** Recipes that landed, minus something — an unknown cuisine name, say */
  notes: Array<{ file: string; note: string }>;
};

/**
 * Detect archive format by inspecting contents
 * - Norish: manifest.json declaring the norish-recipes format
 * - Mealie: contains database.json
 * - Mealie Legacy: folder-per-recipe with inline JSON
 * - Mela: contains .melarecipe files
 * - Paprika: contains .paprikarecipe files
 * - Recipe Keeper: recipes.html carrying Recipe Keeper's itemprops
 * - MyRecipeBox: contains recipes_<n>.json files
 * - Tandoor: contains nested .zip files with recipe.json inside
 */
export type ArchiveInfo = {
  format: ArchiveFormat;
  count: number;
};

/**
 * If every entry in the zip lives under a single top-level directory,
 * return a JSZip scoped to that directory ("unwrapping" it).
 * This handles the common case where zip tools wrap all content in a
 * root folder (e.g. `mealie-export-2024/recipe-slug/recipe.json`).
 */
function unwrapSingleRootFolder(zip: JSZip): JSZip {
  const topLevelNames = new Set<string>();
  let hasRootFiles = false;

  zip.forEach((relativePath) => {
    // Ignore directory entries themselves (they end with /)
    if (relativePath.endsWith("/") && !relativePath.includes("/", 0)) {
      // top-level directory entry like "mealie-export/"
      return;
    }

    const firstSlash = relativePath.indexOf("/");

    if (firstSlash === -1) {
      // File at root level (not inside any folder)
      hasRootFiles = true;
    } else {
      topLevelNames.add(relativePath.slice(0, firstSlash));
    }
  });

  // If there's exactly one top-level folder and no root-level files, unwrap
  if (topLevelNames.size === 1 && !hasRootFiles) {
    const wrapperName = [...topLevelNames][0]!;
    const inner = zip.folder(wrapperName);

    if (inner) return inner;
  }

  return zip;
}

function createArchiveRecipeId(): string {
  // Archive import is the recipe-creation entry point for archived recipes, so
  // each recipe sequence gets one ID here and that same ID must be reused for
  // media storage, DTO construction, and final persistence.
  return randomUUID();
}

function rewriteRecipeMediaUrl(
  url: string | null | undefined,
  fromRecipeId: string,
  toRecipeId: string
) {
  if (!url || !url.startsWith(`/recipes/${fromRecipeId}/`)) {
    return url;
  }

  return `/recipes/${toRecipeId}${url.slice(`/recipes/${fromRecipeId}`.length)}`;
}

async function rehomeArchiveMediaToRecipe(
  dto: FullRecipeInsertDTO,
  targetRecipeId: string
): Promise<FullRecipeInsertDTO> {
  const sourceRecipeId = dto.id;

  if (!sourceRecipeId || sourceRecipeId === targetRecipeId) {
    return dto;
  }

  const sourceDir = path.join(SERVER_CONFIG.UPLOADS_DIR, "recipes", sourceRecipeId);
  const targetDir = path.join(SERVER_CONFIG.UPLOADS_DIR, "recipes", targetRecipeId);

  try {
    await fs.access(sourceDir);
    await fs.mkdir(targetDir, { recursive: true });
    await fs.cp(sourceDir, targetDir, { recursive: true, force: true });
    await fs.rm(sourceDir, { recursive: true, force: true });
  } catch (error) {
    log.warn(
      { err: error, sourceRecipeId, targetRecipeId },
      "Failed to move archive media to existing recipe directory"
    );
  }

  return {
    ...dto,
    id: targetRecipeId,
    images: dto.images?.map((image) => ({
      ...image,
      image: rewriteRecipeMediaUrl(image.image, sourceRecipeId, targetRecipeId) ?? image.image,
    })),
    videos: dto.videos?.map((video) => ({
      ...video,
      video: rewriteRecipeMediaUrl(video.video, sourceRecipeId, targetRecipeId) ?? video.video,
      thumbnail:
        rewriteRecipeMediaUrl(video.thumbnail, sourceRecipeId, targetRecipeId) ?? video.thumbnail,
    })),
    steps: dto.steps?.map((step) => ({
      ...step,
      images: step.images?.map((image) => ({
        ...image,
        image: rewriteRecipeMediaUrl(image.image, sourceRecipeId, targetRecipeId) ?? image.image,
      })),
    })),
  };
}

/**
 * Detect archive format and count recipes in one pass
 */
export async function getArchiveInfo(rawZip: JSZip): Promise<ArchiveInfo> {
  // Unwrap single root directory wrapper if present
  const zip = unwrapSingleRootFolder(rawZip);

  // Check for Norish Recipe Archive first: the manifest positively
  // identifies the format, so it always wins over content heuristics.
  if (await isNorishArchive(zip)) {
    // A newer major is refused here, while the caller is still deciding
    // whether to import at all — so the refusal reaches the user as one
    // clear message instead of a per-entry error partway through a run
    // that was already reported as started.
    await assertSupportedNorishArchive(zip);

    return {
      format: ArchiveFormat.NORISH,
      count: countNorishRecipes(zip),
    };
  }

  // Check for Mealie format (database.json)
  const databaseFile = zip.file("database.json");

  if (databaseFile) {
    const databaseJson = await databaseFile.async("string");
    const data = JSON.parse(databaseJson);

    return {
      format: ArchiveFormat.MEALIE,
      count: data.recipes?.length || 0,
    };
  }

  // Check for Mela format (.melarecipe files)
  const melaFiles = zip.file(/\.melarecipe$/i);

  if (melaFiles.length > 0) {
    return {
      format: ArchiveFormat.MELA,
      count: melaFiles.length,
    };
  }

  // Check for Paprika format (.paprikarecipe files)
  const paprikaFiles = zip.file(/\.paprikarecipe$/i);

  if (paprikaFiles.length > 0) {
    return {
      format: ArchiveFormat.PAPRIKA,
      count: paprikaFiles.length,
    };
  }

  // Check for Recipe Keeper format (recipes.html holding its recipe blocks)
  const recipeKeeperHtml = await readRecipeKeeperHtml(zip);
  const recipeKeeperCount = recipeKeeperHtml ? countRecipeKeeperRecipes(recipeKeeperHtml) : 0;

  if (recipeKeeperCount > 0) {
    return { format: ArchiveFormat.RECIPE_KEEPER, count: recipeKeeperCount };
  }

  // Check for MyRecipeBox format (recipes_<n>.json arrays)
  const myRecipeBoxCount = await detectMyRecipeBoxArchive(zip);

  if (myRecipeBoxCount > 0) {
    return { format: ArchiveFormat.MYRECIPEBOX, count: myRecipeBoxCount };
  }

  // Check for Tandoor format (nested .zip files containing recipe.json)
  const nestedZips = zip.file(/\.zip$/i);

  if (nestedZips.length > 0) {
    // Try to load first nested zip and check for recipe.json
    const firstZip = nestedZips[0];

    if (firstZip) {
      try {
        const firstZipBuffer = await firstZip.async("arraybuffer");
        const nestedZip = await JSZip.loadAsync(firstZipBuffer);
        const recipeFile = nestedZip.file("recipe.json");

        if (recipeFile) {
          return {
            format: ArchiveFormat.TANDOOR,
            count: nestedZips.length,
          };
        }
      } catch {
        // Not a valid Tandoor format
      }
    }
  }

  // Check for Mealie legacy format (folder-per-recipe with inline JSON)
  const legacyCount = await detectMealieLegacyArchive(zip);

  if (legacyCount > 0) {
    return {
      format: ArchiveFormat.MEALIE_LEGACY,
      count: legacyCount,
    };
  }

  return { format: ArchiveFormat.UNKNOWN, count: 0 };
}

/**
 * Calculate dynamic batch size based on total recipe count
 * - <100 recipes: batch size 10
 * - 100-500 recipes: batch size 25
 * - >500 recipes: batch size 50
 */
export function calculateBatchSize(total: number): number {
  if (total < 100) return 10;
  if (total <= 500) return 25;

  return 50;
}

/**
 * Item yielded by recipe generators for the generic import loop
 */
export type RecipeImportItem = {
  dto: FullRecipeInsertDTO;
  fileName: string;
  /** Optional imported rating (1-5) to save for the importing user */
  importedRating?: number;
  /** Optional favourite mark to apply for the importing user */
  importedFavorite?: boolean;
  /** Titles of the cookbooks the source files this recipe under */
  cookbooks?: string[];
  /** What this recipe lost on the way in, surfaced in the import result */
  note?: { file: string; note: string };
};

/**
 * Item that can be either a parsed recipe or a parsing error
 */
export type RecipeImportItemOrError =
  RecipeImportItem | { dto: undefined; fileName: string; parseError: string };

/**
 * Check if an import item is a parsing error
 */
function isParseError(
  item: RecipeImportItemOrError
): item is Extract<RecipeImportItemOrError, { parseError: string }> {
  return "parseError" in item;
}

async function applyImportedMarks(
  userId: string,
  recipeId: string,
  importedRating: number | undefined,
  importedFavorite: boolean | undefined
): Promise<void> {
  if (importedRating) {
    try {
      await rateRecipe(userId, recipeId, importedRating);
    } catch {
      // Ignore rating errors - don't fail the import
    }
  }

  if (importedFavorite) {
    try {
      await addFavorite(userId, recipeId);
    } catch {
      // Ignore favorite errors - don't fail the import
    }
  }
}

/**
 * Files landed recipes into the importer's own cookbooks by title (ADR-0022):
 * the one already bearing it, or a new one. Each title is looked up once per
 * run, filing only ever adds a membership, and a failure is logged and never
 * fails the import, like the imported rating.
 */
function createCookbookFiler(userId: string) {
  const cookbookIds = new Map<string, string>();

  return async (recipeId: string, titles: string[] | undefined): Promise<CookbookFiling[]> => {
    const filings: CookbookFiling[] = [];

    if (!titles) return filings;

    for (const title of titles) {
      const trimmed = title.trim();
      const key = trimmed.toLowerCase();

      if (!trimmed) continue;

      try {
        let cookbookId = cookbookIds.get(key);
        let created: CookbookSummaryDTO | undefined;

        if (!cookbookId) {
          cookbookId = (await findOwnCookbookIdByTitle(userId, trimmed)) ?? undefined;

          if (!cookbookId) {
            created = await createCookbook({ userId, title: trimmed });
            cookbookId = created.id;
          }

          cookbookIds.set(key, cookbookId);
        }

        await addRecipeToCookbook(cookbookId, recipeId);
        filings.push({ cookbookId, created });
      } catch (error) {
        log.warn({ err: error, recipeId, title: trimmed }, "Failed to file imported recipe");
      }
    }

    return filings;
  };
}

/** A cookbook a landed recipe was filed into. */
export type CookbookFiling = {
  cookbookId: string;
  /** The cookbook as this filing made it, when it had to make one */
  created?: CookbookSummaryDTO;
};

/** What a recipe's landing did that the caller announces. */
export type LandedRecipe = {
  /**
   * The creation result of a recipe the run newly inserted, for the
   * enrichment hand-off; a recipe the run overwrote carries none, since like
   * every other import path an existing recipe is not announced again.
   */
  inserted?: CreateRecipeResult;
  cookbooks: CookbookFiling[];
};

/**
 * Told about each entry as the loop finishes it, and about what a recipe's
 * landing did the moment it lands.
 */
export type ImportProgressListener = (
  current: number,
  recipe?: RecipeDashboardDTO,
  error?: { file: string; error: string },
  note?: { file: string; note: string },
  landed?: LandedRecipe
) => void;

/**
 * Generic import loop that handles duplicate detection, persistence, and progress reporting.
 * Takes an async generator that yields parsed recipe DTOs or parsing errors.
 */
export async function importRecipeItems(
  items: AsyncGenerator<RecipeImportItemOrError, void, unknown>,
  userId: string,
  householdId: string,
  onProgress?: ImportProgressListener
): Promise<ImportResult> {
  const imported: RecipeDashboardDTO[] = [];
  const errors: Array<{ file: string; error: string }> = [];
  const notes: Array<{ file: string; note: string }> = [];
  // Every recipe this run has written. A second entry sharing its name is a
  // different recipe, never a correction, so it is found again by URL only:
  // an archive never overwrites its own recipes by name (ADR-0022).
  const writtenThisRun = new Set<string>();
  const fileIntoCookbooks = createCookbookFiler(userId);
  let current = 0;

  for await (const item of items) {
    current++;

    // Handle parsing errors
    if (isParseError(item)) {
      const error = { file: item.fileName, error: item.parseError };

      errors.push(error);
      onProgress?.(current, undefined, error, undefined);
      continue;
    }

    // Handle regular import items
    const { dto, fileName, importedRating, importedFavorite, cookbooks, note } = item;

    // Recorded only once the recipe actually lands: an entry that then fails
    // is reported as an error, and has nothing to say about what it lost.
    const recordNote = () => {
      if (note) notes.push(note);
    };

    try {
      // Check for duplicates
      const existingId = await findExistingRecipe(householdId, dto.url, dto.name, [
        ...writtenThisRun,
      ]);

      if (existingId) {
        const overwriteDto = await rehomeArchiveMediaToRecipe(
          await matchImportedTags(householdId, dto),
          existingId
        );

        // The receiving instance extracts its own Dish Colour from the
        // media it just rehomed; nothing colour-shaped travels in an archive.
        await updateResolvedRecipe(existingId, userId, await withDishColorForUpdate(overwriteDto), {
          userId,
        });

        writtenThisRun.add(existingId);
        await applyImportedMarks(userId, existingId, importedRating, importedFavorite);
        const filings = await fileIntoCookbooks(existingId, cookbooks);

        const updatedRecipe = await dashboardRecipe(existingId);

        if (updatedRecipe) {
          imported.push(updatedRecipe);
          recordNote();
          onProgress?.(current, updatedRecipe, undefined, note, { cookbooks: filings });
        }

        continue;
      }

      const recipeId = dto.id;

      if (!recipeId) {
        throw new Error("Archive recipe missing preallocated recipe ID");
      }

      const created = await createImportedRecipe(recipeId, userId, householdId, dto);

      let filings: CookbookFiling[] = [];

      if (created) {
        writtenThisRun.add(created.recipeId);
        await applyImportedMarks(userId, created.recipeId, importedRating, importedFavorite);
        filings = await fileIntoCookbooks(created.recipeId, cookbooks);
      }

      // Fetch recipe AFTER saving rating so averageRating is included in the DTO
      const recipe = created ? await dashboardRecipe(created.recipeId) : null;

      if (recipe) {
        imported.push(recipe);
        recordNote();
        onProgress?.(current, recipe, undefined, note, {
          inserted: created?.status === "inserted" ? created : undefined,
          cookbooks: filings,
        });
      }
    } catch (e: unknown) {
      const error = { file: fileName, error: String((e as Error)?.message || e) };

      errors.push(error);
      onProgress?.(current, undefined, error, undefined);
    }
  }

  return { imported, errors, notes };
}

/** What an archive's recipes map into: the household's Cuisines (and the instance's) by folded
 * name, and its Category list. */
export type ArchiveVocabulary = { cuisines: Map<string, string>; categories: string[] };

export async function loadArchiveVocabulary(householdId: string): Promise<ArchiveVocabulary> {
  const [cuisines, categories] = await Promise.all([
    listEntryRows("cuisine", householdId),
    listCategoryNamesForHousehold(householdId),
  ]);

  return {
    cuisines: new Map(cuisines.map((cuisine) => [entryFold(cuisine.name), cuisine.id])),
    categories,
  };
}

function droppedCuisinesNote(
  fileName: string,
  droppedCuisines: string[]
): RecipeImportItem["note"] {
  return droppedCuisines.length > 0
    ? { file: fileName, note: `Unknown cuisines dropped: ${droppedCuisines.join(", ")}` }
    : undefined;
}

function droppedPhotosNote(fileName: string, droppedPhotos: number): RecipeImportItem["note"] {
  return droppedPhotos > 0
    ? {
        file: fileName,
        note: `Photos beyond the first ${MAX_RECIPE_IMAGES} dropped: ${droppedPhotos}`,
      }
    : undefined;
}

/**
 * Generator for Norish Recipe Archive recipes.
 */
async function* generateNorishRecipes(
  zip: JSZip,
  vocabulary: ArchiveVocabulary,
  withEmbeddedVideos: boolean
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  const manifest = await readNorishManifest(zip);

  assertSupportedNorishFormatVersion(manifest);

  const entries = await extractNorishRecipes(zip);

  for (const entry of entries) {
    if (entry.parseError !== undefined) {
      yield { dto: undefined, fileName: entry.fileName, parseError: entry.parseError };
      continue;
    }

    try {
      const { dto, droppedCuisines, importedRating, importedFavorite, cookbooks } =
        await parseNorishRecipeToDTO(
          entry.json,
          createArchiveRecipeId(),
          vocabulary.cuisines,
          zip.folder(entry.folderKey),
          vocabulary.categories,
          withEmbeddedVideos,
          hasOlderLines(manifest)
        );

      const fileName = `recipe_${dto.name}`;

      yield {
        dto,
        fileName,
        importedRating,
        importedFavorite,
        cookbooks,
        note: droppedCuisinesNote(fileName, droppedCuisines),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      yield { dto: undefined, fileName: entry.fileName, parseError: errorMessage };
    }
  }
}

/**
 * Generator for Mela recipes
 */
async function* generateMelaRecipes(
  zip: JSZip,
  household: readonly string[]
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  let i = 0;

  for await (const melaRecipe of parseMelaArchive(zip)) {
    if ("parseError" in melaRecipe) {
      yield { dto: undefined, ...melaRecipe };
      continue;
    }

    const fileName = `recipe_${++i}.melarecipe`;

    try {
      const dto = await parseMelaRecipeToDTO(melaRecipe, createArchiveRecipeId(), household);

      yield { dto, fileName, importedFavorite: melaRecipe.favorite === true || undefined };
    } catch (error) {
      yield {
        dto: undefined,
        fileName,
        parseError: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

/**
 * Generator for Mealie recipes
 * Builds lookup maps for foods, units, tags, and categories before processing recipes.
 * Catches parsing errors and yields them as error items instead of throwing.
 * Calculates average rating from Mealie's users_to_recipes and saves to importing user.
 */
async function* generateMealieRecipes(
  zip: JSZip,
  household: readonly string[],
  cuisineIdsByName: ReadonlyMap<string, string>
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  const { recipes, database } = await parseMealieArchive(zip);

  // Build lookup maps once for efficient resolution
  const lookups = buildMealieLookups(database);

  for (const mealieRecipe of recipes) {
    const recipeName = mealieRecipe.name || mealieRecipe.id;
    const fileName = `recipe_${recipeName}`;

    try {
      const ingredients = database.recipes_ingredients.filter(
        (ing) => ing.recipe_id === mealieRecipe.id
      );
      const instructions = database.recipe_instructions.filter(
        (inst) => inst.recipe_id === mealieRecipe.id
      );
      const imageBuffer = await extractMealieRecipeImage(zip, mealieRecipe.id);

      const dto = await parseMealieRecipeToDTO(
        mealieRecipe,
        ingredients,
        instructions,
        lookups,
        createArchiveRecipeId(),
        imageBuffer,
        household
      );

      // Calculate average rating from Mealie's users_to_recipes
      let importedRating: number | undefined;
      const ratings = lookups.recipeRatings.get(mealieRecipe.id);

      if (ratings && ratings.length > 0) {
        const avg = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;

        // Round to nearest integer (1-5), clamped to valid range
        importedRating = Math.max(1, Math.min(5, Math.round(avg)));
      }

      const { cuisineIds, droppedCuisines } = matchCuisineNames(
        mealieRecipe.recipeCuisine ? [mealieRecipe.recipeCuisine] : [],
        cuisineIdsByName
      );

      yield {
        dto: { ...dto, cuisines: cuisineIds },
        fileName,
        importedRating,
        importedFavorite: lookups.favoriteRecipes.has(mealieRecipe.id) || undefined,
        note: droppedCuisinesNote(fileName, droppedCuisines),
      };
    } catch (error) {
      // Yield error item instead of throwing to allow import to continue
      const errorMessage = error instanceof Error ? error.message : String(error);

      yield {
        dto: undefined,
        fileName,
        parseError: errorMessage,
      };
    }
  }
}

/**
 * Generator for Mealie legacy recipes (folder-per-recipe with inline JSON)
 */
async function* generateMealieLegacyRecipes(
  zip: JSZip,
  household: readonly string[]
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  const recipes = await extractMealieLegacyRecipes(zip);

  for (const { recipe, folderName } of recipes) {
    const recipeName = recipe.name || recipe.id;
    const fileName = `recipe_${recipeName}`;

    try {
      const imageBuffer = await extractMealieLegacyImage(zip, folderName);

      const dto = await parseMealieLegacyRecipeToDTO(
        recipe,
        createArchiveRecipeId(),
        imageBuffer,
        household
      );

      // Use inline rating if present
      let importedRating: number | undefined;

      if (recipe.rating != null && recipe.rating > 0) {
        importedRating = Math.max(1, Math.min(5, Math.round(recipe.rating)));
      }

      if (dto) {
        yield { dto, fileName, importedRating };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      yield {
        dto: undefined,
        fileName,
        parseError: errorMessage,
      };
    }
  }
}

/**
 * Generator for Tandoor recipes
 */
async function* generateTandoorRecipes(
  zip: JSZip,
  household: readonly string[]
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  for await (const entry of extractTandoorRecipes(zip)) {
    if ("parseError" in entry) {
      yield { dto: undefined, ...entry };
      continue;
    }

    const { recipe, image, fileName } = entry;

    try {
      const dto = await parseTandoorRecipeToDTO(recipe, createArchiveRecipeId(), image, household);

      yield { dto, fileName };
    } catch (error) {
      yield {
        dto: undefined,
        fileName,
        parseError: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

/**
 * Generator for Paprika recipes
 */
async function* generatePaprikaRecipes(
  zip: JSZip,
  household: readonly string[]
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  for await (const entry of extractPaprikaRecipes(zip)) {
    if ("parseError" in entry) {
      yield { dto: undefined, ...entry };
      continue;
    }

    const { recipe, image, fileName } = entry;
    const importedRating =
      recipe.rating && Number.isFinite(recipe.rating) && recipe.rating > 0
        ? Math.round(recipe.rating)
        : undefined;

    try {
      const dto = await parsePaprikaRecipeToDTO(recipe, createArchiveRecipeId(), image, household);

      yield { dto, fileName, importedRating };
    } catch (error) {
      yield {
        dto: undefined,
        fileName,
        parseError: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

/**
 * Generator for Recipe Keeper recipes
 */
async function* generateRecipeKeeperRecipes(
  zip: JSZip,
  household: readonly string[]
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  const html = await readRecipeKeeperHtml(zip);

  for (const recipe of html ? extractRecipeKeeperRecipes(html) : []) {
    const fileName = `recipe_${recipe.name}`;

    try {
      const { dto, importedRating, importedFavorite, cookbooks, droppedPhotos } =
        await parseRecipeKeeperRecipeToDTO(recipe, createArchiveRecipeId(), zip, household);

      yield {
        dto,
        fileName,
        importedRating,
        importedFavorite,
        cookbooks,
        note: droppedPhotosNote(fileName, droppedPhotos),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      yield { dto: undefined, fileName, parseError: errorMessage };
    }
  }
}

/**
 * Generator for MyRecipeBox recipes
 */
async function* generateMyRecipeBoxRecipes(
  zip: JSZip,
  household: readonly string[]
): AsyncGenerator<RecipeImportItemOrError, void, unknown> {
  const photos = myRecipeBoxPhotos(zip);

  for await (const entry of extractMyRecipeBoxRecipes(zip)) {
    if ("parseError" in entry) {
      yield { dto: undefined, ...entry };
      continue;
    }

    const { recipe, fileName } = entry;

    try {
      const { dto, importedRating, importedFavorite, droppedPhotos } =
        await parseMyRecipeBoxRecipeToDTO(recipe, createArchiveRecipeId(), photos, household);

      yield {
        dto,
        fileName,
        importedRating,
        importedFavorite,
        note: droppedPhotosNote(fileName, droppedPhotos),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      yield { dto: undefined, fileName, parseError: errorMessage };
    }
  }
}

/**
 * Import archive (auto-detects Norish, Mela, Mealie, Paprika, Tandoor, Recipe Keeper, or MyRecipeBox format)
 */
export async function importArchive(
  importer: { userId: string; householdId: string; isServerAdmin: boolean },
  archive: Buffer | JSZip,
  onProgress?: ImportProgressListener
): Promise<ImportResult> {
  const rawZip = Buffer.isBuffer(archive) ? await loadArchive(archive) : archive;

  // Unwrap single root directory wrapper if present
  const zip = unwrapSingleRootFolder(rawZip);

  const { format } = await getArchiveInfo(zip);

  if (format === ArchiveFormat.UNKNOWN) {
    throw new Error(
      "Unknown archive format. Expected .norishrecipes, .melarecipes, .paprikarecipes, .rtk, or a Mealie, Tandoor or Recipe Keeper .zip export"
    );
  }

  // Select generator based on format
  let generator: AsyncGenerator<RecipeImportItemOrError, void, unknown>;
  // An archive's categories match the importing household's list.
  const vocabulary = await loadArchiveVocabulary(importer.householdId);
  const household = vocabulary.categories;

  switch (format) {
    case ArchiveFormat.NORISH:
      generator = generateNorishRecipes(
        zip,
        vocabulary,
        archiveKeepsEmbeddedVideos(importer.isServerAdmin)
      );
      break;
    case ArchiveFormat.MELA:
      generator = generateMelaRecipes(zip, household);
      break;
    case ArchiveFormat.MEALIE:
      generator = generateMealieRecipes(zip, household, vocabulary.cuisines);
      break;
    case ArchiveFormat.MEALIE_LEGACY:
      generator = generateMealieLegacyRecipes(zip, household);
      break;
    case ArchiveFormat.PAPRIKA:
      generator = generatePaprikaRecipes(zip, household);
      break;
    case ArchiveFormat.TANDOOR:
      generator = generateTandoorRecipes(zip, household);
      break;
    case ArchiveFormat.RECIPE_KEEPER:
      generator = generateRecipeKeeperRecipes(zip, household);
      break;
    case ArchiveFormat.MYRECIPEBOX:
      generator = generateMyRecipeBoxRecipes(zip, household);
      break;
  }

  return importRecipeItems(generator, importer.userId, importer.householdId, onProgress);
}
