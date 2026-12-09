"use client";

import { BackLink } from "@/components/page-transition";
import DoubleTapContainer from "@/components/shared/double-tap-container";
import HeartButton from "@/components/shared/heart-button";
import { SharedFromChip } from "@/components/shared/household-mark";
import {
  AuthorChip,
  ReadonlyRecipeMedia,
  ReadonlyRecipeSummary,
} from "@/features/recipes/components/read-only";
import { useBackDestination } from "@/hooks/use-back-destination";
import { ArrowLeftIcon } from "@heroicons/react/16/solid";
import { Card } from "@heroui/react";

import type { LibraryTypeFilter } from "@norish/shared/contracts";
import {
  useActiveAllergies,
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
import { RecipeSection } from "./recipe-sections";

export default function RecipePageDesktop({
  libraryType,
  onPrint,
}: {
  libraryType: LibraryTypeFilter;
  onPrint: () => void;
}) {
  const recipe = useLoadedPageRecipe();
  const { allergies, allergySet } = useActiveAllergies();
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
        {/* LEFT column: Info card + Ingredients card (stacked) */}
        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-2">
          {/* Info Card */}
          <Card className="rounded-2xl">
            <Card.Content className="space-y-5 p-6">
              <ReadonlyRecipeSummary
                actions={<ActionsMenu id={recipe.id} onPrint={onPrint} />}
                allergies={allergies}
                allergySet={allergySet}
                recipe={recipe}
              />
              <div className="pt-2">
                <CookingMode fullWidth />
              </div>
            </Card.Content>
          </Card>

          {left.map((name) => (
            <RecipeSection key={name} layout="desktop" name={name} />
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
              topLeftContent={
                recipe.author ? (
                  <AuthorChip
                    image={recipe.author.image}
                    name={recipe.author.name}
                    userId={recipe.author.id}
                  />
                ) : null
              }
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
            <RecipeSection key={name} layout="desktop" name={name} />
          ))}
        </div>
      </div>
    </div>
  );
}
