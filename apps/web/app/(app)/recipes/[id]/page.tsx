import { RecipeScreen } from "@/features/recipes/recipe-screen";
import { readRecipeFilters } from "@/lib/recipe-filters-server";
import { z } from "zod";

import { DEFAULT_LIBRARY_TYPE_FILTER } from "@norish/shared/contracts";

/** A recipe; opened from a shared plan's entry (`?entry=`), it offers Add to plan from it. */
export default async function RecipePage({ params, searchParams }: PageProps<"/recipes/[id]">) {
  const [{ id }, { entry }, filters] = await Promise.all([
    params,
    searchParams,
    readRecipeFilters(),
  ]);

  return (
    <RecipeScreen
      entryId={z.uuid().safeParse(entry).data}
      libraryType={filters?.libraryType ?? DEFAULT_LIBRARY_TYPE_FILTER}
      recipeId={id}
    />
  );
}
