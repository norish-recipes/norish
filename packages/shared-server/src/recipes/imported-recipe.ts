import type { RecipeCopy } from "@norish/db/repositories/saved-copies";
import type { FullRecipeInsertDTO, FullRecipeUpdateDTO } from "@norish/shared/contracts";
import {
  createResolvedRecipe,
  updateResolvedRecipe,
} from "@norish/shared-server/ingredients/recipe-lines";
import { withDishColor, withDishColorForUpdate } from "@norish/shared-server/media/dish-color";
import { rehomeRecipeMedia } from "@norish/shared-server/media/rehome";
import { matchImportedTags } from "@norish/shared-server/recipes/imported-tags";

/** A new recipe an import writes: its Tags matched to the household's, its Dish Colour read. */
export async function createImportedRecipe(
  recipeId: string,
  userId: string,
  householdId: string,
  payload: FullRecipeInsertDTO,
  copy?: RecipeCopy
) {
  return createResolvedRecipe(
    recipeId,
    userId,
    await withDishColor(await matchImportedTags(householdId, payload)),
    { userId },
    { copy }
  );
}

/** A list the import filled, or nothing where it found none, so the recipe keeps its own. */
function whenFound<T>(list: T[] | undefined): T[] | undefined {
  return list && list.length > 0 ? list : undefined;
}

/**
 * A recipe written over from a fresh import of its source: a reimport. The
 * import's media move from the folder it was parsed under into the recipe's,
 * and every system's lines and steps become what the source holds now, with
 * the system it is written in. What the source no longer offers — a picture,
 * a video, Tags, Cuisines, Categories — the recipe keeps, so a page that lost
 * its photo does not take the recipe's with it.
 */
export async function reimportRecipe(
  recipeId: string,
  userId: string,
  householdId: string,
  payload: FullRecipeInsertDTO,
  parsedUnder: string
) {
  const {
    id: _id,
    images,
    videos,
    tags,
    cuisines,
    categories,
    ...content
  } = await rehomeRecipeMedia(await matchImportedTags(householdId, payload), recipeId, parsedUnder);
  const update: FullRecipeUpdateDTO = {
    ...content,
    originalSystem: content.originalSystem ?? null,
    images: whenFound(images),
    videos: whenFound(videos),
    tags: whenFound(tags),
    cuisines: whenFound(cuisines),
    categories: whenFound(categories),
  };

  return updateResolvedRecipe(
    recipeId,
    userId,
    await withDishColorForUpdate(update),
    { userId },
    undefined,
    undefined,
    { everySystem: true }
  );
}
