import path from "node:path";
import JSZip from "jszip";
import { z } from "zod";

import { FullRecipeInsertDTO } from "@norish/shared/contracts";
import { MAX_RECIPE_IMAGES } from "@norish/shared/contracts/zod";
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
  distinct,
  parseHumanDurationToMinutes,
  parseServings,
  saveBufferImage,
  sumMinutes,
} from "./parser-helpers";

/** A MyRecipeBox (.rtk) export is a zip of `recipes_<n>.json` chunks and the photos they
 * name by their path on the phone. */
const RECIPE_FILE_PATTERN = /^recipes_(\d+)\.json$/i;

// An optional field of the wrong type is read as unset; a wrong recipe text reports the entry.
const TextSchema = z.string().nullish().catch(null);
const TextOrNumberSchema = z
  .union([z.string(), z.number().transform(String)])
  .nullish()
  .catch(null);
const LabelsSchema = z
  .array(z.object({ title: z.string() }).nullable().catch(null))
  .nullish()
  .catch(null);

export const MyRecipeBoxRecipeSchema = z.object({
  title: z.string(),
  description: TextSchema,
  preparationTime: TextOrNumberSchema,
  cookingTime: TextOrNumberSchema,
  inactiveTime: TextOrNumberSchema,
  totalTime: TextOrNumberSchema,
  quantity: z.union([z.string(), z.number()]).nullish().catch(null),
  ingredients: z.string().nullish(),
  instructions: z.string().nullish(),
  pictures: z.array(z.string().nullable().catch(null)).nullish().catch(null),
  url: TextSchema,
  video: TextSchema,
  notes: TextSchema,
  cookware: TextSchema,
  nutrition: TextSchema,
  categories: LabelsSchema,
  tags: LabelsSchema,
  keywords: TextSchema,
  favorite: z.boolean().nullish().catch(null),
  rating: z.union([z.number(), z.string()]).nullish().catch(null).transform(parseNutritionValue),
});

export type MyRecipeBoxRecipe = z.infer<typeof MyRecipeBoxRecipeSchema>;

export type ParsedMyRecipeBoxRecipe = {
  dto: FullRecipeInsertDTO;
  importedRating?: number;
  importedFavorite?: boolean;
  /** How many photos the gallery had no room for */
  droppedPhotos: number;
};

/** The `recipes_<n>.json` chunks at the archive root, in the order of their number. */
function listRecipeFiles(zip: JSZip): JSZip.JSZipObject[] {
  // A file inside a wrapper folder keeps that folder in its name.
  const indexOf = (file: JSZip.JSZipObject) =>
    Number(RECIPE_FILE_PATTERN.exec(path.win32.basename(file.name))?.[1]);

  return zip.file(RECIPE_FILE_PATTERN).sort((a, b) => indexOf(a) - indexOf(b));
}

/** How many entries the import will report, unreadable ones included, or 0 when no entry
 * is a MyRecipeBox recipe. */
export async function detectMyRecipeBoxArchive(zip: JSZip): Promise<number> {
  let total = 0;
  let sawRecipe = false;

  for await (const entry of extractMyRecipeBoxRecipes(zip)) {
    total++;
    if (!("parseError" in entry)) sawRecipe = true;
  }

  return sawRecipe ? total : 0;
}

/** Every file of the archive by its bare name; one at the root wins over one in a folder. */
export function myRecipeBoxPhotos(zip: JSZip): Map<string, JSZip.JSZipObject> {
  const photos = new Map<string, JSZip.JSZipObject>();

  zip.forEach((relativePath, file) => {
    const name = path.win32.basename(relativePath);

    if (!file.dir && (name === relativePath || !photos.has(name))) photos.set(name, file);
  });

  return photos;
}

/** A duration as MyRecipeBox writes it, where a bare number ("20", "~40") is minutes. */
export function parseMyRecipeBoxDurationToMinutes(value?: string | null): number | undefined {
  const bareMinutes = value?.trim().match(/^~?\s*(\d{1,5})$/);

  return bareMinutes ? Number(bareMinutes[1]) || undefined : parseHumanDurationToMinutes(value);
}

/** "1 serving", "par portion"; never "4 portions" or "1 portion (100 g)". */
function isPerServing(servingSize: string): boolean {
  return (
    /^(?:(?:1|per|par|pro|por)\s+)*(?:serving|portion|portie|porzione|porci[oó]n|person|personne)(?![\p{L}\d])/iu.test(
      servingSize
    ) && !/(?<!\d)100\s*(?:g|ml)/i.test(servingSize)
  );
}

/** The `key : value` block known to be per serving, or none: a block per 100 g or for some
 * other weight, perhaps the whole recipe, would store a wrong number. */
function perServingBlock(raw: string): Map<string, string> | undefined {
  const entries = raw.split(/\r?\n/).flatMap((line): Array<[string, string]> => {
    const sep = line.indexOf(":");
    const value = line.slice(sep + 1).trim();

    return sep > 0 && value ? [[line.slice(0, sep).trim().toLowerCase(), value]] : [];
  });
  // `servingSize` closes its block, or opens it when the text starts with one.
  const opens = entries[0]?.[0] === "servingsize";
  const blocks = [new Map<string, string>()];

  for (const [key, value] of entries) {
    if (key === "servingsize" && opens) blocks.push(new Map());
    // Two values for one key in a block: no telling which is per serving.
    if (blocks.at(-1)!.has(key)) return undefined;
    blocks.at(-1)!.set(key, value);
    if (key === "servingsize" && !opens) blocks.push(new Map());
  }

  const filled = blocks.filter((block) => block.size > 0);

  return filled.find((block) => {
    const servingSize = block.get("servingsize");

    return servingSize === undefined ? filled.length === 1 : isPerServing(servingSize);
  });
}

/** Nutrition per serving, or nothing when none is stated: an untouched form is all zeros. */
function parseMyRecipeBoxNutrition(raw: string | null | undefined) {
  const block = perServingBlock(raw ?? "");
  const four = {
    calories: parseNutritionValue(block?.get("calories")),
    fat: parseNutritionValue(block?.get("fat")),
    carbs: parseNutritionValue(
      block?.get("carbohydrate") ?? block?.get("carbohydrates") ?? block?.get("carbs")
    ),
    protein: parseNutritionValue(block?.get("protein")),
  };
  const extras = {
    saturatedFat: parseNutritionValue(block?.get("saturatedfat")),
    transFat: parseNutritionValue(block?.get("transfat")),
    cholesterol: parseMilligrams(block?.get("cholesterol")),
    sodium: parseMilligrams(block?.get("sodium")),
    sugars: parseNutritionValue(block?.get("sugar") ?? block?.get("sugars")),
    fiber: parseNutritionValue(block?.get("fiber")),
  };

  return [...Object.values(four), ...Object.values(extras)].some(Boolean)
    ? recipeNutritionOf({ ...four, extras })
    : {};
}

/** Each label once, trimmed, without the empty ones. */
function labelsOf(names: Array<string | undefined>): string[] {
  return distinct(names.flatMap((name) => name?.trim() || []));
}

/** Parse a validated MyRecipeBox recipe into a `FullRecipeInsertDTO`. */
export async function parseMyRecipeBoxRecipeToDTO(
  recipe: MyRecipeBoxRecipe,
  recipeId: string,
  photos: ReadonlyMap<string, JSZip.JSZipObject>,
  householdCategories: readonly string[]
): Promise<ParsedMyRecipeBoxRecipe> {
  const validated = MyRecipeBoxRecipeSchema.parse(recipe);
  const title = validated.title.trim();

  if (!title) {
    throw new Error("Missing recipe title");
  }

  const prepMinutes = parseMyRecipeBoxDurationToMinutes(validated.preparationTime);
  const cookMinutes = parseMyRecipeBoxDurationToMinutes(validated.cookingTime);
  const inactiveMinutes = parseMyRecipeBoxDurationToMinutes(validated.inactiveTime);
  const totalMinutes =
    parseMyRecipeBoxDurationToMinutes(validated.totalTime) ??
    sumMinutes(prepMinutes, cookMinutes, inactiveMinutes);

  const categoryTitles = labelsOf((validated.categories ?? []).map((entry) => entry?.title));
  // Cookware becomes tags, as Mealie's tools do.
  const allLabels = labelsOf([
    ...categoryTitles,
    ...(validated.tags ?? []).map((entry) => entry?.title),
    ...(validated.keywords?.split(",") ?? []),
    // A comma before a digit is a decimal or a size: "moule 22,5 cm".
    ...(validated.cookware?.split(/[;\n]|,(?! ?\d)/) ?? []),
  ]);

  const rawUrl = validated.url?.trim();
  const url = rawUrl && isUrl(rawUrl) ? rawUrl : undefined;
  const video = validated.video?.trim();
  const notes = [validated.notes?.trim(), video && isUrl(video) ? video : undefined]
    .filter(Boolean)
    .join("\n\n");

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

  const photoNames = [
    ...new Set((validated.pictures ?? []).flatMap((p) => (p && path.win32.basename(p)) || [])),
  ];
  const images: Array<{ image: string; order: number }> = [];

  for (const name of photoNames.slice(0, MAX_RECIPE_IMAGES)) {
    const file = photos.get(name);
    const saved = file ? await saveBufferImage(await file.async("nodebuffer"), recipeId) : null;

    if (saved) images.push({ image: saved, order: images.length });
  }

  const importedRating =
    validated.rating && validated.rating > 0
      ? Math.max(1, Math.min(5, Math.round(validated.rating)))
      : undefined;

  return {
    dto: carriedLists(
      {
        ...dto,
        id: recipeId,
        notes: notes || undefined,
        categories: sortSourceCategories(categoryTitles, householdCategories).categories,
        ...parseMyRecipeBoxNutrition(validated.nutrition),
        images,
      },
      allLabels.length > 0
    ),
    importedRating,
    importedFavorite: validated.favorite === true || undefined,
    droppedPhotos: Math.max(0, photoNames.length - MAX_RECIPE_IMAGES),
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
