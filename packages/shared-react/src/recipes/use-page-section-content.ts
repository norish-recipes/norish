"use client";

import type { WorkedOutNutrition } from "@norish/shared/lib/recipe-nutrition";
import { hasSubstantiveProvenance } from "@norish/shared/lib/recipe-enrichment";

import type { RecipeSection } from "./recipe-tabs";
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

/** Something stored, or a run in flight; a quiet failure leaves whatever is stored. */
export function hasProvenance(
  recipe: Parameters<typeof hasSubstantiveProvenance>[0],
  isInferring: boolean
): boolean {
  return isInferring || hasSubstantiveProvenance(recipe);
}

/** Where it came from or who added it. */
export function hasSource(recipe: {
  url: string | null;
  author?: { name?: string | null } | null;
}): boolean {
  return Boolean(recipe.url || recipe.author?.name);
}

/** The sections whose content the recipe alone decides, for the page and a Share Link. */
export function recipeSectionContent(recipe: {
  recipeIngredients: readonly unknown[];
  steps?: readonly unknown[] | null;
  notes?: string | null;
  url: string | null;
  author?: { name?: string | null } | null;
}) {
  return {
    ingredients: recipe.recipeIngredients.length > 0,
    steps: Boolean(recipe.steps?.length),
    notes: Boolean(recipe.notes),
    source: hasSource(recipe),
  };
}

/** Which of the page recipe's sections have something to show, which is what its tabs draw. */
export function usePageSectionContent(): Record<RecipeSection, boolean> {
  const recipe = useLoadedPageRecipe();
  const enrichment = usePageEnrichment();
  const workedOut = useWorkedOutNutrition(recipe);
  const [hiddenItems] = useDevicePreference("hiddenItems");
  const { canUse } = useRights().of(recipe);
  const { cookbooks } = useRecipeCookbooksQuery(
    canUse && !hiddenItems.includes("cookbooks") ? recipe.id : null
  );

  return {
    ...recipeSectionContent(recipe),
    nutrition: hasNutrition(recipe, workedOut, enrichment.isBusy("nutrition-estimation")),
    provenance: hasProvenance(recipe, enrichment.isBusy("recipe-provenance")),
    cookbooks: canUse && cookbooks.length > 0,
    rating: canUse,
  };
}
