"use client";

import type { WorkedOutNutrition } from "@norish/shared/lib/recipe-nutrition";
import { tagsBesideCategories } from "@norish/shared/lib/helpers";
import { originCountryLabel } from "@norish/shared/lib/recipe-provenance";

import type { RecipeField } from "./recipe-tabs";
import type { NutritionFigures } from "./section-display";
import { useDevicePreference, useRights } from "../reader";
import { nutritionValues } from "./section-display";
import { useRecipeCookbooksQuery } from "./use-recipe-cookbooks-query";
import { useLoadedPageRecipe, usePageEnrichment } from "./use-recipe-page";
import { useWorkedOutNutrition } from "./use-worked-out-nutrition";

/** Stored values, a worked-out total, or a read or run in flight. */
export function hasNutrition(
  recipe: NutritionFigures,
  workedOut: { nutrition: WorkedOutNutrition | null; isLoading: boolean },
  isEstimating: boolean
): boolean {
  return (
    nutritionValues(recipe, 1).hasData ||
    workedOut.nutrition?.perServing != null ||
    workedOut.isLoading ||
    isEstimating
  );
}

/** The tags Info lists: those that don't repeat a category. */
export function infoTags(recipe: {
  categories: readonly string[];
  tags: readonly { name: string }[];
}): string[] {
  return tagsBesideCategories(
    recipe.tags.map((tag) => tag.name),
    recipe.categories
  );
}

/** The fields the recipe alone decides, for the page and a Share Link. */
export function recipeSectionContent(recipe: {
  recipeIngredients: readonly unknown[];
  steps?: readonly unknown[] | null;
  notes?: string | null;
  categories: readonly string[];
  tags: readonly { name: string }[];
  cuisines?: readonly unknown[];
  originCountry?: string | null;
  originCountryName?: string | null;
  originRegion?: string | null;
  provenanceNote?: string | null;
  url: string | null;
  author?: { name?: string | null } | null;
}) {
  return {
    ingredients: recipe.recipeIngredients.length > 0,
    steps: Boolean(recipe.steps?.length),
    notes: Boolean(recipe.notes),
    categories: recipe.categories.length > 0,
    tags: infoTags(recipe).length > 0,
    cuisines: Boolean(recipe.cuisines?.length),
    // The locale picks which name, never whether there is one.
    country: originCountryLabel(recipe, "en") !== null,
    region: Boolean(recipe.originRegion?.trim()),
    provenanceNote: Boolean(recipe.provenanceNote?.trim()),
    author: Boolean(recipe.author?.name),
    source: Boolean(recipe.url),
  };
}

/** Which of the page recipe's fields have something to show, which is what its tabs draw. */
export function usePageSectionContent(): Record<RecipeField, boolean> {
  const recipe = useLoadedPageRecipe();
  const enrichment = usePageEnrichment();
  const workedOut = useWorkedOutNutrition(recipe);
  const [hiddenItems] = useDevicePreference("hiddenItems");
  const { canUse } = useRights().of(recipe);
  const { cookbooks } = useRecipeCookbooksQuery(
    canUse && !hiddenItems.includes("cookbooks") ? recipe.id : null
  );
  // A provenance run in flight replaces the group, so the origin card stands in for all of it.
  const inferring = enrichment.isBusy("recipe-provenance");

  return {
    ...recipeSectionContent(recipe),
    ...(inferring && { cuisines: false, country: true, region: true, provenanceNote: true }),
    nutrition: hasNutrition(recipe, workedOut, enrichment.isBusy("nutrition-estimation")),
    cookbooks: canUse && cookbooks.length > 0,
    rating: canUse,
  };
}
