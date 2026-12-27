"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { OfflineUnavailable } from "@/app/~offline/offline-unavailable";
import { HouseholdCopyPill } from "@/components/recipes/shared-copy-pill";
import { ErrorView } from "@/components/shared/error-view";
import { NotFoundView } from "@/components/shared/not-found-view";
import { ScreenWakeLock } from "@/features/recipes/components/page/page-wake-lock";
import RecipePageDesktop from "@/features/recipes/components/page/recipe-page-desktop";
import RecipePageMobile from "@/features/recipes/components/page/recipe-page-mobile";
import RecipePrint from "@/features/recipes/components/page/recipe-print";
import { RecipePageTint } from "@/features/recipes/components/read-only";
import RecipeSkeleton from "@/features/recipes/components/skeleton/recipe-skeleton";
import { useRecipeEnrichmentSubscription } from "@/features/recipes/hooks/use-recipe-enrichment";
import { useRecipeSubscription } from "@/features/recipes/hooks/use-recipe-subscription";
import { useTranslations } from "next-intl";

import type { LibraryTypeFilter } from "@norish/shared/contracts";
import { useIngredientsSubscription } from "@norish/shared-react/config";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { useRights } from "@norish/shared-react/reader";
import {
  LoadedPageRecipe,
  RecipePageProvider,
  useAutoConversion,
  useCookbooksSubscription,
  useRatingsSubscription,
  useRecipeQuery,
  useShareLinkSubscription,
  useStartServings,
} from "@norish/shared-react/recipes";

/** What the page draws kept current, cooking mode included; mounted once for the page. */
function RecipeSubscriptions({ recipeId }: { recipeId: string }) {
  useRecipeSubscription(recipeId);
  useShareLinkSubscription({ kind: "recipe", id: recipeId });
  useRecipeEnrichmentSubscription(recipeId);
  useRatingsSubscription();
  useCookbooksSubscription();
  useIngredientsSubscription();

  return null;
}

function RecipePageContent({ recipeId, libraryType, entryId }: RecipeScreenProps) {
  const { recipe, state, retry } = useRecipeQuery(recipeId);
  const t = useTranslations("recipes.detail");
  const [printOpen, setPrintOpen] = useState(false);
  const rights = useRights();

  useAutoConversion();
  // Every surface of the page names the recipe's foods: its lines, cooking mode, the steps' chips.
  useIngredientIcons(recipe?.recipeIngredients.map((line) => line.ingredientId) ?? [], recipeId);

  // Not found and no access read alike.
  if (state === "not-found") {
    return <NotFoundView message={t("notFoundMessage")} title={t("notFound")} />;
  }

  if (state === "offline") return <OfflineUnavailable />;

  if (state === "failed") return <ErrorView onRetry={retry} />;

  if (!recipe) {
    return <RecipeSkeleton />;
  }

  return (
    <LoadedPageRecipe recipe={recipe}>
      <RecipePageTint dishColor={recipe.dishColor}>
        {/* Desktop layout - smooth fade in */}
        <div key={`${recipe?.id}-desktop`} className="fade-in hidden md:block">
          <RecipePageDesktop libraryType={libraryType} onPrint={() => setPrintOpen(true)} />
        </div>

        {/* Mobile layout - full width, smooth fade in */}
        <div
          key={`${recipe?.id}-mobile`}
          className="fade-in -mx-4 -mt-10 flex w-[calc(100%+2rem)] flex-col md:hidden"
        >
          <RecipePageMobile libraryType={libraryType} onPrint={() => setPrintOpen(true)} />
        </div>
        <RecipePrint open={printOpen} onOpenChange={setPrintOpen} />
        <HouseholdCopyPill
          entryId={entryId}
          id={recipe.id}
          kind="recipe"
          shared={rights.of(recipe).sharedFrom !== null}
        />
      </RecipePageTint>
    </LoadedPageRecipe>
  );
}

type RecipeScreenProps = {
  recipeId: string;
  /** The shared plan's entry it was opened from, whose Add to plan it offers. */
  entryId?: string;
  /** The Library's lens, which names the way back to it. */
  libraryType: LibraryTypeFilter;
};

/** Opens the page at a Planned Meal's servings (`?servings=`); the recipe is never written. */
function PlannedServings() {
  const asked = Number(useSearchParams().get("servings"));

  useStartServings(asked > 0 ? asked : undefined);

  return null;
}

/** The recipe page, from the live route or the offline bootstrap for a Warm Set recipe. */
export function RecipeScreen({ recipeId, libraryType, entryId }: RecipeScreenProps) {
  return (
    <RecipePageProvider recipeId={recipeId}>
      <RecipeSubscriptions recipeId={recipeId} />
      <ScreenWakeLock />
      <PlannedServings />
      <RecipePageContent entryId={entryId} libraryType={libraryType} recipeId={recipeId} />
    </RecipePageProvider>
  );
}
