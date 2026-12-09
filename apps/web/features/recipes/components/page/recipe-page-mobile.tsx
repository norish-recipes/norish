import { BackLink } from "@/components/page-transition";
import DoubleTapContainer from "@/components/shared/double-tap-container";
import HeartButton from "@/components/shared/heart-button";
import { SharedFromChip } from "@/components/shared/household-mark";
import { ReadonlyRecipeMedia, RecipeHeaderMobile } from "@/features/recipes/components/read-only";
import {
  MOBILE_RECIPE_MEDIA_HEIGHT_STYLE,
  RECIPE_HERO_CHROME_BUTTON_CLASS,
  RECIPE_HERO_CHROME_OFFSET_CLASS,
} from "@/features/recipes/lib/recipe-layout-constants";
import { useBackDestination } from "@/hooks/use-back-destination";
import { ArrowLeftIcon } from "@heroicons/react/16/solid";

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
  usePageServings,
  useWorkedOutNutrition,
} from "@norish/shared-react/recipes";
import { cssFloatingDockContentClearance } from "@norish/web/config/css-tokens";

import ActionsMenu from "./actions-menu";
import CookingMode from "./cooking-mode/cooking-mode";
import { RecipeSection } from "./recipe-sections";

/**
 * The phone's recipe page: a header on the page background, then one list of Recipe Sections in
 * the reader's Section Order. A section with nothing to show draws no card, so a bare recipe is
 * a shorter page rather than a page of empty boxes.
 */
export default function RecipePageMobile({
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
  const { showNutrition } = visibility;
  const sections = useArrangedSections("phone").flat();
  const { canUse, sharedFrom, listed } = useRights().of(recipe);
  const back = useBackDestination(libraryType, listed);
  const showFavorites = visibility.showFavorites && canUse;

  const isFavorite = checkFavorite(recipe.id);
  const handleToggleFavorite = () => toggleFavorite(recipe.id);

  return (
    <div
      className="flex w-full flex-col"
      style={{ marginTop: "calc(-1.5rem - env(safe-area-inset-top))" }}
    >
      {/* Hero Image/Video Carousel */}
      <div
        className="relative w-full overflow-hidden"
        style={{ height: MOBILE_RECIPE_MEDIA_HEIGHT_STYLE }}
      >
        {/* The photo runs out rather than stopping: it dissolves into the
            page's own ground over its lower half, so the title reads as
            continuing the picture instead of sitting on a lid dropped over
            it. Drawn over the media rather than as a lightened image, so a
            video and a carousel fade the same way a still does. */}
        <DoubleTapContainer
          className="h-full w-full"
          doubleTapEnabled={showFavorites}
          onDoubleTap={() => {
            if (showFavorites) handleToggleFavorite();
          }}
        >
          {/* Chrome floats on the photo as real objects — surface, border and
              shadow — so the content below can start with the recipe rather
              than with navigation (ADR-0020). */}
          <ReadonlyRecipeMedia
            aspectRatio="4/3"
            chromeClassName={RECIPE_HERO_CHROME_OFFSET_CLASS}
            className="h-full rounded-none shadow-none"
            expandControlSlot="topLeft"
            recipe={recipe}
            rounded={false}
            showAuthorFallback={false}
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

        <div
          aria-hidden
          className="from-background via-background/45 pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-20% via-55% to-transparent"
        />
      </div>

      {/* The header sits in the tail of that fade, on the page background;
          only the sections below it are cards. The trailing padding clears the
          floating cook pill, so the last card is never hidden behind it —
          read off the row's own geometry rather than guessed, because a guess
          stops clearing the pill on a phone with a home indicator. */}
      <div
        className="relative z-10 -mt-24 flex flex-col gap-4 px-4"
        style={{ paddingBottom: cssFloatingDockContentClearance }}
      >
        {/* The Glance Bar restates what the sections below render, so it reads
            the servings the ingredients are actually scaled to rather than the
            stored figure — a bar disagreeing with the row under it is exactly
            the bug a restating bar invites. */}
        <PageRecipeHeader showCalories={showNutrition} />

        {sections.map((name) => (
          <RecipeSection key={name} layout="mobile" name={name} />
        ))}
      </div>

      {/* Out of the content flow entirely, so it never scrolls away. */}
      {/* Save takes the left corner on a shared recipe, so Cook moves right. */}
      <CookingMode floating align={sharedFrom ? "end" : "start"} />
    </div>
  );
}

/** The Glance Bar, apart from the page, so a change of servings renders only it. */
function PageRecipeHeader({ showCalories }: { showCalories: boolean }) {
  const recipe = useLoadedPageRecipe();
  const servings = usePageServings();
  const { allergies, allergySet } = useActiveAllergies();
  const { nutrition: workedOut } = useWorkedOutNutrition(recipe);

  return (
    <RecipeHeaderMobile
      allergies={allergies}
      allergySet={allergySet}
      recipe={{
        ...recipe,
        servings,
        // A total worked out from the lines is restated too, as the card shows it.
        calories: recipe.calories ?? workedOut?.perServing?.calories ?? null,
      }}
      showCalories={showCalories}
    />
  );
}
