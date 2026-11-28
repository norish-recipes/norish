import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import JSZip from "jszip";

import type { CreateRecipeResult } from "@norish/db/repositories/recipes";
import type { SavedFrom } from "@norish/db/repositories/share-link-copies";
import type { FullRecipeDTO } from "@norish/shared/contracts";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { createCookbookCopy } from "@norish/db/repositories/cookbooks";
import { recipeHouseholdId } from "@norish/db/repositories/list-entries";
import { getRecipeFull, recipeCopyState } from "@norish/db/repositories/recipes";
import { findCookbookCopy } from "@norish/db/repositories/share-link-copies";
import { serverLogger as log } from "@norish/shared-server/logger";
import {
  deleteRecipeImagesDir,
  saveCookbookImageBytes,
  sweepCookbookImages,
} from "@norish/shared-server/media/storage";
import { createImportedRecipe } from "@norish/shared-server/recipes/imported-recipe";

import { archiveRecordOf } from "./norish-export";
import { extractNorishRecipes, parseNorishRecipeToDTO } from "./norish-parser";
import { streamNorishArchive } from "./norish-writer";
import { loadArchiveVocabulary } from "./parser";

/** Who saves the copy: it is theirs, in their household. */
export type CopyReader = { userId: string; householdId: string };

/** A recipe to copy, and the Share Link and recipe it was read through, when it was. */
export type RecipeToCopy = { recipeId: string; savedFrom?: SavedFrom };

/** The reader's household's recipe for a source; `inserted` when this save wrote it. */
export type CopiedRecipe = { sourceId: string; recipeId: string; inserted?: CreateRecipeResult };

/** A copy carries the recipe's facts, Cuisines and origin included, but not its provenance note. */
function asCopied(recipe: FullRecipeDTO): FullRecipeDTO {
  return { ...recipe, provenanceNote: null };
}

/** The reader's household's copy of each recipe, mapped in as a Recipe Archive import maps it.
 * The write reuses one the household already has, decided under the household's lock. */
export async function copyRecipesToHousehold(
  reader: CopyReader,
  sources: RecipeToCopy[]
): Promise<CopiedRecipe[]> {
  const loaded = await Promise.all(sources.map((source) => getRecipeFull(source.recipeId)));
  const recipes = loaded.flatMap((recipe) => (recipe ? [recipe] : []));

  if (recipes.length === 0) return [];

  // ponytail: the whole set is zipped in memory; stream entries if cookbooks grow very large.
  const zip = await JSZip.loadAsync(
    await buffer(
      streamNorishArchive({
        records: (async function* () {
          for (const recipe of recipes) yield await archiveRecordOf(asCopied(recipe));
        })(),
        exporter: { name: null, origin: SERVER_CONFIG.AUTH_URL },
        exportedAt: new Date(),
        recipeCount: recipes.length,
      })
    )
  );
  const [vocabulary, entries] = await Promise.all([
    loadArchiveVocabulary(reader.householdId),
    extractNorishRecipes(zip),
  ]);
  const sourceById = new Map(sources.map((source) => [source.recipeId, source]));
  const copied: CopiedRecipe[] = [];

  for (const entry of entries) {
    const source = sourceById.get(entry.folderKey);

    if (!source || entry.parseError !== undefined) continue;
    const mintedId = randomUUID();
    const created = await writeCopy(mintedId, async () => {
      const { dto } = await parseNorishRecipeToDTO(
        entry.json,
        mintedId,
        vocabulary.cuisines,
        zip.folder(entry.folderKey),
        vocabulary.categories
      );

      return createImportedRecipe(mintedId, reader.userId, reader.householdId, dto, {
        householdId: reader.householdId,
        savedFrom: source.savedFrom,
      });
    });

    if (!created) continue;
    copied.push({
      sourceId: entry.folderKey,
      recipeId: created.recipeId,
      inserted: created.status === "inserted" ? created : undefined,
    });
  }

  return copied;
}

/** A copy's write; the media written under `mintedId` goes unless that recipe now exists. */
async function writeCopy(
  mintedId: string,
  write: () => Promise<CreateRecipeResult | null>
): Promise<CreateRecipeResult | null> {
  const created = await write().catch(async (err: unknown) => {
    // A step after the commit can throw too; the committed recipe keeps its media.
    if ((await recipeHouseholdId(mintedId)) === null) await deleteRecipeImagesDir(mintedId);
    throw err;
  });

  if (created?.recipeId !== mintedId) await deleteRecipeImagesDir(mintedId);

  return created;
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

/** The reader's household's copy of a cookbook its Share Link names, or a Household Share shows
 * (`shareLinkId` null), holding the copy of each recipe it shows now. A copy never follows the
 * original: one already held is returned untouched. */
export async function copyCookbookToHousehold(
  reader: CopyReader,
  cookbook: { id: string; title: string; image: string | null },
  shareLinkId: string | null,
  recipeIds: string[]
): Promise<CopiedCookbook> {
  const savedFrom = { shareLinkId, cookbookId: cookbook.id };
  const saved = await findCookbookCopy(reader.householdId, savedFrom);

  if (saved) return { cookbookId: saved, created: false, recipes: [] };
  const held: CopiedRecipe[] = [];
  const toCopy: RecipeToCopy[] = [];

  for (const recipeId of recipeIds) {
    const state = await recipeCopyState(reader.householdId, recipeId, shareLinkId);

    if (state?.id) held.push({ sourceId: recipeId, recipeId: state.id });
    else if (state) toCopy.push({ recipeId, savedFrom: { shareLinkId, recipeId } });
  }
  const recipes = [...held, ...(await copyRecipesToHousehold(reader, toCopy))];
  const mintedId = randomUUID();
  const copy = await createCookbookCopy({
    id: mintedId,
    userId: reader.userId,
    householdId: reader.householdId,
    title: cookbook.title,
    image: await copyCookbookCover(cookbook.image, cookbook.id, mintedId),
    savedFrom,
    recipeIds: recipes.map((recipe) => recipe.recipeId),
  }).catch(async (err: unknown) => {
    await sweepCookbookImages(mintedId);
    throw err;
  });

  if (!copy.created) await sweepCookbookImages(mintedId);

  return { ...copy, recipes };
}
