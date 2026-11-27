import type { RecipeCopy } from "@norish/db/repositories/share-link-copies";
import type { FullRecipeInsertDTO } from "@norish/shared/contracts";
import { createResolvedRecipe } from "@norish/shared-server/ingredients/recipe-lines";
import { withDishColor } from "@norish/shared-server/media/dish-color";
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
