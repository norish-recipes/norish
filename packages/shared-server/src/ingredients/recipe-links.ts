import { usableRecipeIdsOf } from "@norish/db/repositories/recipes";
import { linkedRecipeIds, unlinkRecipes } from "@norish/shared/lib/recipe-links";

type LinkingText = {
  recipeIngredients?: { ingredientName?: string }[];
  steps?: { step: string }[];
};

/** The payload with each link to a recipe its household may not use left as the name alone, so
 * a recipe never points at one it only sees through a share. */
export async function withUsableRecipeLinks<P extends LinkingText>(
  payload: P,
  householdId: string
): Promise<P> {
  const texts = [
    ...(payload.recipeIngredients ?? []).map((line) => line.ingredientName ?? ""),
    ...(payload.steps ?? []).map((step) => step.step),
  ];
  const ids = linkedRecipeIds(texts);

  if (ids.length === 0) return payload;
  const usable = await usableRecipeIdsOf(householdId, ids);
  const keep = (id: string) => usable.has(id);

  return {
    ...payload,
    recipeIngredients: payload.recipeIngredients?.map((line) =>
      line.ingredientName === undefined
        ? line
        : { ...line, ingredientName: unlinkRecipes(line.ingredientName, keep) }
    ),
    steps: payload.steps?.map((step) => ({ ...step, step: unlinkRecipes(step.step, keep) })),
  };
}
