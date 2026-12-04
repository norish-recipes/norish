import { recipePageRoutes } from "@/lib/tab-routes";

import { useLoadedPageRecipe, usePageAbilities } from "@norish/shared-react/recipes";

/** Where the recipe page's viewer and Servings sheet open. */
export function usePageRoutes() {
  return recipePageRoutes(useLoadedPageRecipe().id, usePageAbilities().link);
}
