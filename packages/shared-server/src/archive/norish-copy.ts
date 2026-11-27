import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import JSZip from "jszip";

import type { CreateRecipeResult } from "@norish/db/repositories/recipes";
import type { SavedFrom } from "@norish/db/repositories/share-link-copies";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { listCategoryNamesForHousehold } from "@norish/db/repositories/categories";
import { addRecipesToCookbook, createCookbookCopy } from "@norish/db/repositories/cookbooks";
import { getRecipeFull } from "@norish/db/repositories/recipes";
import { findRecipeCopy } from "@norish/db/repositories/share-link-copies";
import { createResolvedRecipe } from "@norish/shared-server/ingredients/recipe-lines";
import { serverLogger as log } from "@norish/shared-server/logger";
import { withDishColor } from "@norish/shared-server/media/dish-color";
import {
  deleteRecipeImagesDir,
  saveCookbookImageBytes,
  sweepCookbookImages,
} from "@norish/shared-server/media/storage";
import { matchImportedTags } from "@norish/shared-server/recipes/imported-tags";
import { FullRecipeDTO } from "@norish/shared/contracts";

import { archiveRecordOf } from "./norish-export";
import { extractNorishRecipes, parseNorishRecipeToDTO } from "./norish-parser";
import { streamNorishArchive } from "./norish-writer";
import { loadCuisineVocabulary } from "./parser";

/** Who saves the copy: it is theirs, in their household. */
export type CopyReader = { userId: string; householdId: string };

/** A recipe to copy, and the Share Link and recipe it was read through, when it was. */
export type RecipeToCopy = { recipeId: string; savedFrom?: SavedFrom };

/** The reader's household's recipe for a source; `inserted` when this save wrote it. */
export type CopiedRecipe = { sourceId: string; recipeId: string; inserted?: CreateRecipeResult };

/**
 * The reader's household's copy of each recipe, written along the Recipe Archive path, so tags,
 * categories and foods map into the household as an archive import maps them and the media is
 * copied. One the household has already (its own, one by URL, or one saved from the same link)
 * is reused, and the write itself decides that again under the household's lock.
 */
export async function copyRecipesToHousehold(
  reader: CopyReader,
  sources: RecipeToCopy[]
): Promise<CopiedRecipe[]> {
  const copied: CopiedRecipe[] = [];
  const toWrite: Array<{ source: RecipeToCopy; recipe: FullRecipeDTO }> = [];

  for (const source of sources) {
    const recipe = await getRecipeFull(source.recipeId);

    if (!recipe) continue;
    const reused =
      recipe.householdId === reader.householdId
        ? recipe.id
        : await findRecipeCopy({ householdId: reader.householdId, ...source }, recipe.url);

    if (reused) copied.push({ sourceId: recipe.id, recipeId: reused });
    else toWrite.push({ source, recipe });
  }

  if (toWrite.length === 0) return copied;

  // ponytail: the whole set is zipped in memory; stream entries if cookbooks grow very large.
  const zip = await JSZip.loadAsync(
    await buffer(
      streamNorishArchive({
        records: (async function* () {
          for (const { recipe } of toWrite) yield await archiveRecordOf(recipe);
        })(),
        exporter: { name: null, origin: SERVER_CONFIG.AUTH_URL },
        exportedAt: new Date(),
        recipeCount: toWrite.length,
      })
    )
  );
  const [cuisines, categories, entries] = await Promise.all([
    loadCuisineVocabulary(reader.householdId),
    listCategoryNamesForHousehold(reader.householdId),
    extractNorishRecipes(zip),
  ]);
  const sourceById = new Map(toWrite.map(({ source }) => [source.recipeId, source]));

  for (const entry of entries) {
    const source = sourceById.get(entry.folderKey);

    if (!source || entry.parseError !== undefined) continue;
    const mintedId = randomUUID();
    const { dto } = await parseNorishRecipeToDTO(
      entry.json,
      mintedId,
      cuisines,
      zip.folder(entry.folderKey),
      categories
    );
    const created = await createResolvedRecipe(
      mintedId,
      reader.userId,
      await withDishColor(await matchImportedTags(reader.householdId, dto)),
      { userId: reader.userId },
      undefined,
      { householdId: reader.householdId, savedFrom: source.savedFrom }
    );

    if (!created) continue;
    // A save that lost the race to another reuses its copy; the media it wrote goes.
    if (created.recipeId !== mintedId) await deleteRecipeImagesDir(mintedId);
    copied.push({
      sourceId: entry.folderKey,
      recipeId: created.recipeId,
      inserted: created.status === "inserted" ? created : undefined,
    });
  }

  return copied;
}

/** The cover a cookbook uploaded, copied into the new cookbook's folder; null when none. */
async function copyCookbookCover(
  image: string | null,
  fromId: string,
  toId: string
): Promise<string | null> {
  if (!image?.startsWith(`/cookbooks/${fromId}/`)) return null;

  try {
    const bytes = await fs.readFile(path.join(SERVER_CONFIG.UPLOADS_DIR, image));

    return await saveCookbookImageBytes(bytes, toId);
  } catch (err) {
    log.warn({ err, cookbookId: fromId }, "Could not copy a cookbook cover");

    return null;
  }
}

export type CopiedCookbook = { cookbookId: string; created: boolean; recipes: CopiedRecipe[] };

/**
 * The reader's household's copy of a cookbook its Share Link names, holding the copy of each
 * recipe it shows now; saving the link again reuses the cookbook and its recipes.
 */
export async function copyCookbookToHousehold(
  reader: CopyReader,
  cookbook: { id: string; title: string; image: string | null },
  shareLinkId: string,
  recipeIds: string[]
): Promise<CopiedCookbook> {
  const recipes = await copyRecipesToHousehold(
    reader,
    recipeIds.map((recipeId) => ({ recipeId, savedFrom: { shareLinkId, recipeId } }))
  );
  const mintedId = randomUUID();
  const copy = await createCookbookCopy({
    id: mintedId,
    userId: reader.userId,
    householdId: reader.householdId,
    title: cookbook.title,
    image: await copyCookbookCover(cookbook.image, cookbook.id, mintedId),
    shareLinkId,
  });

  if (!copy.created) await sweepCookbookImages(mintedId);
  await addRecipesToCookbook(
    copy.cookbookId,
    recipes.map((recipe) => recipe.recipeId)
  );

  return { ...copy, recipes };
}
