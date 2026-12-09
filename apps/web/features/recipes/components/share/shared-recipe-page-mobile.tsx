"use client";

import type { ReactNode } from "react";
import { AuthLanguageSelector } from "@/components/shared/auth-language-selector";
import { OpenInApp } from "@/components/shared/open-in-app";
import { RecipeSection } from "@/features/recipes/components/page/recipe-sections";
import { ReadonlyRecipeMedia } from "@/features/recipes/components/read-only/readonly-recipe-sections";
import RecipeHeaderMobile from "@/features/recipes/components/read-only/recipe-header-mobile";
import { MOBILE_RECIPE_MEDIA_HEIGHT_STYLE } from "@/features/recipes/lib/recipe-layout-constants";
import { useSharedRecipe, useShareServings } from "@/features/recipes/lib/share-page-store";

import {
  sharedPageSections,
  useDevicePreference,
  useHiddenItemVisibility,
} from "@norish/shared-react/reader";

/**
 * The share page's phone layout, deliberately the app's own (ticket 12): the
 * photo runs edge to edge and dissolves into the page ground, the shared
 * header and Glance Bar sit on that ground, and each section is a card in
 * the default Section Order. What a signed-out reader has no business with
 * simply is not here: no favourites, rating, actions menu or cook
 * button. A signed-in reader's Hidden Items stay hidden here too.
 */
export function SharedRecipePageMobile({
  heading,
  actions,
}: {
  heading?: ReactNode;
  actions: ReactNode;
}) {
  const [hidden] = useDevicePreference("hiddenItems");
  const sections = sharedPageSections("phone", hidden).flat();
  const recipe = useSharedRecipe();

  return (
    <div className="-mx-4 -mt-4 flex w-[calc(100%+2rem)] flex-1 flex-col md:hidden">
      <div
        className="relative w-full overflow-hidden"
        style={{ height: MOBILE_RECIPE_MEDIA_HEIGHT_STYLE }}
      >
        <ReadonlyRecipeMedia
          aspectRatio="4/3"
          chromeClassName="mt-2"
          className="h-full rounded-none shadow-none"
          expandControlSlot="topLeft"
          recipe={recipe}
          rounded={false}
          showAuthorFallback={false}
          topRightContent={
            <div className="flex items-center gap-2">
              <OpenInApp />
              <AuthLanguageSelector />
            </div>
          }
        />

        {/* The same dissolve the app's page draws: the photo runs out into
            the page ground rather than stopping at a card's edge. */}
        <div
          aria-hidden
          className="from-background via-background/45 pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-20% via-55% to-transparent"
        />
      </div>

      <div className="relative z-10 -mt-24 flex flex-1 flex-col gap-4 px-4 pb-6">
        {/* The Glance Bar restates what the sections render, so it reads the
            servings the ingredients are actually scaled to. */}
        {heading}
        <ShareRecipeHeader />

        {sections.map((name) => (
          <RecipeSection shared key={name} layout="phone" name={name} />
        ))}

        {actions}
      </div>
    </div>
  );
}

/** The Glance Bar, apart from the page, so a change of servings renders only it. */
function ShareRecipeHeader() {
  const recipe = useSharedRecipe();
  const servings = useShareServings();
  const { showNutrition } = useHiddenItemVisibility();

  return <RecipeHeaderMobile recipe={{ ...recipe, servings }} showCalories={showNutrition} />;
}
