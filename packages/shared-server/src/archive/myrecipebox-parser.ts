import JSZip from "jszip";
import { z } from "zod";

import { FullRecipeInsertDTO } from "@norish/shared/contracts";
import { sortSourceCategories } from "@norish/shared/lib/category-matcher";
import { isUrl } from "@norish/shared/lib/helpers";
import {
  parseMilligrams,
  parseNutritionValue,
  recipeNutritionOf,
} from "@norish/shared/lib/nutrition-values";

import type { ArchiveEntryError } from "./parser-helpers";
import {
  buildRecipeDTO,
  carriedLists,
  parseHumanDurationToMinutes,
  parseServings,
  saveBufferImage,
  sumMinutes,
} from "./parser-helpers";

/**
 * A MyRecipeBox (.rtk) export is a zip containing chunked `recipes_<n>.json`
 * files alongside root-level image files referenced by local device path.
 */
const RECIPE_FILE_PATTERN = /^recipes_(\d+)\.json$/i;

/** The gallery's limit (FullRecipeInsertSchema). */
const MAX_PHOTOS = 10;

const NamedEntrySchema = z.object({
  title: z.string(),
});

export const MyRecipeBoxRecipeSchema = z.object({
  title: z.string(),
  description: z.string().optional().nullable(),
  preparationTime: z.string().optional().nullable(),
  cookingTime: z.string().optional().nullable(),
  inactiveTime: z.string().optional().nullable(),
  totalTime: z.string().optional().nullable(),
  quantity: z.union([z.string(), z.number()]).optional().nullable(),
  ingredients: z.string().optional().nullable(),
  instructions: z.string().optional().nullable(),
  pictures: z.array(z.string()).optional().nullable(),
  url: z.string().optional().nullable(),
  video: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  cookware: z.string().optional().nullable(),
  nutrition: z.string().optional().nullable(),
  categories: z.array(NamedEntrySchema).optional().nullable(),
  tags: z.array(NamedEntrySchema).optional().nullable(),
  keywords: z.string().optional().nullable(),
  favorite: z.boolean().optional().nullable(),
  rating: z.number().optional().nullable(),
  originalPicture: z.string().optional().nullable(),
  lastModifiedDate: z.string().optional().nullable(),
  uuid: z.string().optional().nullable(),
});

export type MyRecipeBoxRecipe = z.infer<typeof MyRecipeBoxRecipeSchema>;

export type ParsedMyRecipeBoxRecipe = {
  dto: FullRecipeInsertDTO;
  importedRating?: number;
  importedFavorite?: boolean;
  /** How many photos the gallery had no room for */
  droppedPhotos: number;
};

/** Chunked `recipes_<n>.json` files at the archive root, ordered numerically. */
function listRecipeFiles(zip: JSZip): JSZip.JSZipObject[] {
  return zip
    .file(RECIPE_FILE_PATTERN)
    .map((file) => ({
      file,
      index: Number(RECIPE_FILE_PATTERN.exec(file.name)?.[1] ?? 0),
    }))
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.file);
}

/**
 * Count recipes across all `recipes_<n>.json` files, or return 0 when the
 * archive does not match the MyRecipeBox format.
 */
export async function detectMyRecipeBoxArchive(zip: JSZip): Promise<number> {
  const recipeFiles = listRecipeFiles(zip);

  if (recipeFiles.length === 0) return 0;

  let total = 0;
  let sawRecipeTitle = false;

  for (const file of recipeFiles) {
    try {
      const parsed: unknown = JSON.parse(await file.async("string"));

      if (!Array.isArray(parsed)) return 0;

      for (const item of parsed) {
        if (item === null || typeof item !== "object" || Array.isArray(item)) {
          return 0;
        }

        if (typeof (item as Record<string, unknown>).title === "string") {
          sawRecipeTitle = true;
        }
      }

      total += parsed.length;
    } catch {
      return 0;
    }
  }

  return sawRecipeTitle ? total : 0;
}

/**
 * Parse MyRecipeBox duration strings. Bare numbers (e.g. "20") represent
 * minutes; compact hour+minute strings without a minute suffix (e.g. "1h30",
 * "1 h 10") are also handled before falling back to `parseHumanDurationToMinutes`.
 */
export function parseMyRecipeBoxDurationToMinutes(value?: string | null): number | undefined {
  const trimmed = value?.trim();

  if (!trimmed) return undefined;

  const bareMinutes = trimmed.match(/^~?\s*(\d+)$/);

  if (bareMinutes) {
    const minutes = parseInt(bareMinutes[1]!, 10);

    return Number.isFinite(minutes) && minutes > 0 ? minutes : undefined;
  }

  const hoursAndBareMinutes = trimmed.match(/^~?\s*(\d+)\s*(?:hrs?|hours?|h)\s*(\d+)$/i);

  if (hoursAndBareMinutes) {
    const hours = parseInt(hoursAndBareMinutes[1]!, 10);
    const minutes = parseInt(hoursAndBareMinutes[2]!, 10);
    const total = hours * 60 + minutes;

    return Number.isFinite(total) && total > 0 ? total : undefined;
  }

  return parseHumanDurationToMinutes(trimmed);
}

/**
 * Parse MyRecipeBox's multiline `key : value` nutrition text. When a key
 * appears more than once (some exports append a second block for the whole
 * recipe after the per-100g block), the first valid value wins.
 */
function parseMyRecipeBoxNutrition(raw: string | null | undefined) {
  if (!raw?.trim()) return {};

  const core: {
    calories: number | null;
    fat: number | null;
    carbs: number | null;
    protein: number | null;
  } = {
    calories: null,
    fat: null,
    carbs: null,
    protein: null,
  };

  const extras: {
    saturatedFat?: number;
    transFat?: number;
    cholesterol?: number;
    sodium?: number;
    sugars?: number;
    fiber?: number;
  } = {};

  let hasExtras = false;

  const setExtra = (
    key: keyof typeof extras,
    parser: (value: unknown) => number | null,
    value: string
  ) => {
    if (extras[key] !== undefined) return;
    const parsed = parser(value);

    if (parsed !== null) {
      extras[key] = parsed;
      hasExtras = true;
    }
  };

  for (const line of raw.split(/\r?\n/)) {
    const sep = line.indexOf(":");

    if (sep === -1) continue;

    const key = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();

    if (!key || !value) continue;

    switch (key) {
      case "calories":
        core.calories ??= parseNutritionValue(value);
        break;
      case "fat":
        core.fat ??= parseNutritionValue(value);
        break;
      case "carbohydrate":
      case "carbohydrates":
      case "carbs":
        core.carbs ??= parseNutritionValue(value);
        break;
      case "protein":
        core.protein ??= parseNutritionValue(value);
        break;
      case "saturatedfat":
        setExtra("saturatedFat", parseNutritionValue, value);
        break;
      case "transfat":
        setExtra("transFat", parseNutritionValue, value);
        break;
      case "cholesterol":
        setExtra("cholesterol", parseMilligrams, value);
        break;
      case "sodium":
        setExtra("sodium", parseMilligrams, value);
        break;
      case "sugar":
      case "sugars":
        setExtra("sugars", parseNutritionValue, value);
        break;
      case "fiber":
        setExtra("fiber", parseNutritionValue, value);
        break;
    }
  }

  return recipeNutritionOf({
    ...core,
    ...(hasExtras ? { extras } : {}),
  });
}

/** Extract the basename of a device picture path, rejecting empty or traversal names. */
function photoFileName(rawPath: string): string | null {
  const parts = rawPath.split(/[\\/]/);
  const name = parts[parts.length - 1]?.trim() ?? "";

  if (!name || name === "." || name === ".." || name.includes("\0")) return null;

  return name;
}

/** Each name once, matched case-insensitively, preserving first-seen casing. */
function distinct(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const name of names) {
    const trimmed = name.trim();

    if (!trimmed) continue;
    const key = trimmed.toLowerCase();

    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

/** Parse a validated MyRecipeBox recipe into a `FullRecipeInsertDTO`. */
export async function parseMyRecipeBoxRecipeToDTO(
  recipe: MyRecipeBoxRecipe,
  recipeId: string,
  zip: JSZip,
  householdCategories: readonly string[]
): Promise<ParsedMyRecipeBoxRecipe> {
  const validated = MyRecipeBoxRecipeSchema.parse(recipe);
  const title = validated.title.trim();

  if (!title) {
    throw new Error("Missing recipe title");
  }

  const prepMinutes = parseMyRecipeBoxDurationToMinutes(validated.preparationTime);
  const cookMinutes = parseMyRecipeBoxDurationToMinutes(validated.cookingTime);
  const totalMinutes =
    parseMyRecipeBoxDurationToMinutes(validated.totalTime) ?? sumMinutes(prepMinutes, cookMinutes);

  const categoryTitles = distinct((validated.categories ?? []).map((entry) => entry.title));
  const tagTitles = distinct([
    ...(validated.tags ?? []).map((entry) => entry.title),
    ...(validated.keywords ? validated.keywords.split(",") : []),
  ]);
  const allLabels = distinct([...categoryTitles, ...tagTitles]);

  const rawUrl = validated.url?.trim();
  const url = rawUrl && isUrl(rawUrl) ? rawUrl : undefined;

  const dto = await buildRecipeDTO({
    name: title,
    url,
    description: validated.description?.trim() || undefined,
    servings: parseServings(validated.quantity),
    prepMinutes,
    cookMinutes,
    totalMinutes,
    ingredientsText: validated.ingredients ?? undefined,
    instructionsText: validated.instructions ?? undefined,
    categories: allLabels,
  });

  const photoNames = distinct(
    (validated.pictures ?? []).map(photoFileName).filter((name): name is string => name !== null)
  );
  const images: Array<{ image: string; order: number }> = [];

  for (const name of photoNames.slice(0, MAX_PHOTOS)) {
    const file = zip.file(name);
    const saved = file ? await saveBufferImage(await file.async("nodebuffer"), recipeId) : null;

    if (saved) images.push({ image: saved, order: images.length });
  }

  const importedRating =
    typeof validated.rating === "number" &&
    Number.isFinite(validated.rating) &&
    validated.rating > 0
      ? Math.max(1, Math.min(5, Math.round(validated.rating)))
      : undefined;

  return {
    dto: carriedLists(
      {
        ...dto,
        id: recipeId,
        notes: validated.notes?.trim() || undefined,
        categories: sortSourceCategories(categoryTitles, householdCategories).categories,
        ...parseMyRecipeBoxNutrition(validated.nutrition),
        images,
      },
      allLabels.length > 0
    ),
    importedRating,
    importedFavorite: validated.favorite === true || undefined,
    droppedPhotos: Math.max(0, photoNames.length - MAX_PHOTOS),
  };
}

/** Yield MyRecipeBox recipes across all `recipes_<n>.json` chunks. */
export async function* extractMyRecipeBoxRecipes(
  zip: JSZip
): AsyncGenerator<{ recipe: MyRecipeBoxRecipe; fileName: string } | ArchiveEntryError> {
  for (const file of listRecipeFiles(zip)) {
    let entries: unknown;

    try {
      entries = JSON.parse(await file.async("string"));
    } catch (e: unknown) {
      yield { fileName: file.name, parseError: (e as Error)?.message || String(e) };
      continue;
    }

    if (!Array.isArray(entries)) {
      yield { fileName: file.name, parseError: "Expected an array of recipes" };
      continue;
    }

    for (let i = 0; i < entries.length; i++) {
      const raw = entries[i];
      const fallbackName = `${file.name}[${i}]`;

      try {
        const recipe = MyRecipeBoxRecipeSchema.parse(raw);

        const fileName = recipe.title.trim() ? `recipe_${recipe.title.trim()}` : fallbackName;

        yield { recipe, fileName };
      } catch (e: unknown) {
        yield { fileName: fallbackName, parseError: (e as Error)?.message || String(e) };
      }
    }
  }
}
