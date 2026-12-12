"use client";

import { BackLink } from "@/components/page-transition";
import DoubleTapContainer from "@/components/shared/double-tap-container";
import HeartButton from "@/components/shared/heart-button";
import { SharedFromChip } from "@/components/shared/household-mark";
import { ReadonlyRecipeMedia } from "@/features/recipes/components/read-only";
import { RecipeColumns } from "@/features/recipes/components/read-only/recipe-tabs";
import { RECIPE_HERO_CHROME_BUTTON_CLASS } from "@/features/recipes/lib/recipe-layout-constants";
import { useBackDestination } from "@/hooks/use-back-destination";
import { ArrowLeftIcon } from "@heroicons/react/16/solid";

import type { LibraryTypeFilter } from "@norish/shared/contracts";
import { useHiddenItemVisibility, useRights } from "@norish/shared-react/reader";
import {
  useFavoritesMutation,
  useFavoritesQuery,
  useLoadedPageRecipe,
} from "@norish/shared-react/recipes";

import ActionsMenu from "./actions-menu";
import CookingMode from "./cooking-mode/cooking-mode";
import PageRecipeHeader from "./page-recipe-header";
import { RecipeSection, usePageRecipeTabs } from "./recipe-sections";

export default function RecipePageDesktop({
  libraryType,
  onPrint,
}: {
  libraryType: LibraryTypeFilter;
  onPrint: () => void;
}) {
  const recipe = useLoadedPageRecipe();
  const { isFavorite: checkFavorite } = useFavoritesQuery();
  const { toggleFavorite } = useFavoritesMutation();
  const visibility = useHiddenItemVisibility();
  const tabs = usePageRecipeTabs();
  const { canUse, sharedFrom, listed } = useRights().of(recipe);
  const back = useBackDestination(libraryType, listed);
  const showFavorites = visibility.showFavorites && canUse;

  const isFavorite = checkFavorite(recipe.id);
  const handleToggleFavorite = () => toggleFavorite(recipe.id);

  return (
    <div className="hidden flex-col px-6 pb-10 md:flex">
      <RecipeColumns
        header={
          <div className="space-y-5">
            <PageRecipeHeader kind="desktop" showCalories={visibility.showNutrition} />
            <CookingMode fullWidth />
          </div>
        }
        media={
          <DoubleTapContainer
            className="overflow-hidden rounded-2xl"
            doubleTapEnabled={showFavorites}
            onDoubleTap={() => {
              if (showFavorites) handleToggleFavorite();
            }}
          >
            <ReadonlyRecipeMedia
              className="h-[clamp(360px,42vw,520px)] rounded-2xl"
              mediaClassName="min-h-0"
              recipe={recipe}
              topLeftContent={
                <BackLink
                  aria-label={back.label}
                  className={`${RECIPE_HERO_CHROME_BUTTON_CLASS} no-underline`}
                  href={back.href}
                >
                  <ArrowLeftIcon className="size-5" />
                </BackLink>
              }
              topRightContent={
                <>
                  {sharedFrom && <SharedFromChip household={sharedFrom} />}
                  {showFavorites && (
                    <HeartButton
                      showBackground
                      className={RECIPE_HERO_CHROME_BUTTON_CLASS}
                      isFavorite={isFavorite}
                      size="lg"
                      onToggle={handleToggleFavorite}
                    />
                  )}
                  <ActionsMenu
                    buttonClassName={RECIPE_HERO_CHROME_BUTTON_CLASS}
                    id={recipe.id}
                    onPrint={onPrint}
                  />
                </>
              }
            />
          </DoubleTapContainer>
        }
        renderSection={(section) => <RecipeSection kind="desktop" section={section} />}
        // Under the fixed navbar, which ends 5rem down.
        page="app"
        tabs={tabs}
      />
    </div>
  );
}
