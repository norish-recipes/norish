"use client";

import { BackLink } from "@/components/page-transition";
import DoubleTapContainer from "@/components/shared/double-tap-container";
import HeartButton from "@/components/shared/heart-button";
import { SharedFromChip } from "@/components/shared/household-mark";
import { ReadonlyRecipeMedia } from "@/features/recipes/components/read-only";
import { useBackDestination } from "@/hooks/use-back-destination";
import { ArrowLeftIcon } from "@heroicons/react/16/solid";

import type { LibraryTypeFilter } from "@norish/shared/contracts";
import {
  useArrangedSections,
  useHiddenItemVisibility,
  useRights,
} from "@norish/shared-react/reader";
import {
  useFavoritesMutation,
  useFavoritesQuery,
  useLoadedPageRecipe,
} from "@norish/shared-react/recipes";

import ActionsMenu from "./actions-menu";
import CookingMode from "./cooking-mode/cooking-mode";
import PageRecipeHeader from "./page-recipe-header";
import { RecipeSection } from "./recipe-sections";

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
  const [left = [], right = []] = useArrangedSections("desktop");
  const { canUse, sharedFrom, listed } = useRights().of(recipe);
  const back = useBackDestination(libraryType, listed);
  const showFavorites = visibility.showFavorites && canUse;

  const isFavorite = checkFavorite(recipe.id);
  const handleToggleFavorite = () => toggleFavorite(recipe.id);

  return (
    <div className="hidden flex-col space-y-6 px-6 pb-10 md:flex">
      {/* Back link */}
      <div className="w-fit">
        <BackLink
          className="text-muted hover:text-foreground flex items-center gap-1 text-base no-underline"
          href={back.href}
        >
          <ArrowLeftIcon className="h-4 w-4" />
          {back.label}
        </BackLink>
      </div>

      {/* Main content grid: 2 columns */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-5">
        {/* LEFT column: the header on the page ground, then its sections */}
        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-2">
          <div className="space-y-5">
            <PageRecipeHeader
              actions={<ActionsMenu id={recipe.id} pageKind="desktop" onPrint={onPrint} />}
              kind="desktop"
              showCalories={visibility.showNutrition}
            />
            <CookingMode fullWidth />
          </div>

          {left.map((name) => (
            <RecipeSection key={name} kind="desktop" name={name} />
          ))}
        </div>

        {/* RIGHT column: Image + Steps (stacked) */}
        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-3">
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
              topRightContent={
                sharedFrom ? (
                  <SharedFromChip household={sharedFrom} />
                ) : showFavorites ? (
                  <HeartButton
                    showBackground
                    isFavorite={isFavorite}
                    size="lg"
                    onToggle={handleToggleFavorite}
                  />
                ) : null
              }
            />
          </DoubleTapContainer>

          {right.map((name) => (
            <RecipeSection key={name} kind="desktop" name={name} />
          ))}
        </div>
      </div>
    </div>
  );
}
