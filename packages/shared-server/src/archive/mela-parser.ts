import JSZip from "jszip";

import { FullRecipeInsertDTO } from "@norish/shared/contracts";
import { sortSourceCategories } from "@norish/shared/lib/category-matcher";

import type { ArchiveEntryError } from "./parser-helpers";
import {
  buildRecipeDTO,
  carriedLists,
  parseHumanDurationToMinutes,
  parseServings,
  saveBase64Image,
} from "./parser-helpers";

export type MelaRecipe = {
  categories?: string[];
  cookTime?: string;
  date?: number;
  favorite?: boolean;
  id?: string;
  images?: string[];
  ingredients?: string;
  instructions?: string;
  link?: string;
  notes?: string;
  nutrition?: string;
  prepTime?: string;
  text?: string;
  title?: string;
  totalTime?: string;
  wantToCook?: boolean;
  yield?: string | number;
};

/**
 * Parse a single .melarecipe JSON payload and map to our Recipe shape.
 * Image bytes are reconstructed from the first images[] entry if present.
 */
export async function parseMelaRecipeToDTO(
  json: MelaRecipe,
  recipeId: string,
  householdCategories: readonly string[]
): Promise<FullRecipeInsertDTO> {
  const title = (json.title || "").trim();

  if (!title) throw new Error("Missing title");

  // Save first image if present
  let image: string | undefined = undefined;
  const firstImage = json.images?.[0];

  if (firstImage) {
    image = await saveBase64Image(firstImage, recipeId);
  }

  const dto = await buildRecipeDTO({
    name: title,
    image,
    url: json.link || undefined,
    description: json.text || undefined,
    servings: parseServings(json.yield),
    prepMinutes: parseHumanDurationToMinutes(json.prepTime),
    cookMinutes: parseHumanDurationToMinutes(json.cookTime),
    totalMinutes: parseHumanDurationToMinutes(json.totalTime),
    ingredientsText: json.ingredients,
    instructionsText: json.instructions,
    categories: json.categories,
  });

  return carriedLists(
    {
      ...dto,
      id: recipeId,
      categories: sortSourceCategories(json.categories ?? [], householdCategories).categories,
    },
    json.categories !== undefined
  );
}

/** Yields Mela recipes one at a time; each carries its images inline. */
export async function* parseMelaArchive(
  zip: JSZip
): AsyncGenerator<MelaRecipe | ArchiveEntryError> {
  const entries = zip.file(/\.melarecipe$/i);

  for (const entry of entries) {
    let json: MelaRecipe;

    try {
      const text = await entry.async("string");

      json = JSON.parse(text) as MelaRecipe;
    } catch (e: unknown) {
      yield { fileName: entry.name, parseError: (e as Error)?.message || String(e) };
      continue;
    }

    yield json;
  }
}
