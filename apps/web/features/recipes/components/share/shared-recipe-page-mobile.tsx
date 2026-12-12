"use client";

import type { ReactNode } from "react";
import { AuthLanguageSelector } from "@/components/shared/auth-language-selector";
import { OpenInApp } from "@/components/shared/open-in-app";
import { ReadonlyRecipeMedia } from "@/features/recipes/components/read-only/readonly-recipe-sections";
import RecipeHeader from "@/features/recipes/components/read-only/recipe-header";
import { RecipeTabs } from "@/features/recipes/components/read-only/recipe-tabs";
import { MOBILE_RECIPE_MEDIA_HEIGHT_STYLE } from "@/features/recipes/lib/recipe-layout-constants";
import { useSharedRecipe, useShareServings } from "@/features/recipes/lib/share-page-store";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { useHiddenItemVisibility } from "@norish/shared-react/reader";

import { SharedRecipeSection, useSharedRecipeTabs } from "./shared-recipe-section";

/** The share page's phone layout: the app's own, without favourites, rating, actions or cook. */
export function SharedRecipePageMobile({
  heading,
  actions,
}: {
  heading?: ReactNode;
  actions: ReactNode;
}) {
  const tabs = useSharedRecipeTabs();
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
        <ShareRecipeHeader kind="phone" />

        <RecipeTabs
          scrollBack
          renderSection={(section) => <SharedRecipeSection kind="phone" section={section} />}
          tabs={tabs}
        />

        {actions}
      </div>
    </div>
  );
}

/** The Glance Bar, apart from the page, so a change of servings renders only it. */
export function ShareRecipeHeader({ kind }: { kind: DeviceKind }) {
  const recipe = useSharedRecipe();
  const servings = useShareServings();
  const { showNutrition } = useHiddenItemVisibility();

  return <RecipeHeader kind={kind} recipe={{ ...recipe, servings }} showCalories={showNutrition} />;
}
