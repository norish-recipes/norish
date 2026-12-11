"use client";

import { useEffect } from "react";
import { SharedCopyPill } from "@/components/recipes/shared-copy-pill";
import { AuthLanguageSelector } from "@/components/shared/auth-language-selector";
import { NotFoundView } from "@/components/shared/not-found-view";
import { TimerTicker } from "@/components/timer-dock";
import RecipePageTint from "@/features/recipes/components/read-only/recipe-page-tint";
import { PlannedForHeading } from "@/features/recipes/components/share/planned-for-heading";
import { SharedCookbookPage } from "@/features/recipes/components/share/shared-cookbook-page";
import { SharedRecipePageDesktop } from "@/features/recipes/components/share/shared-recipe-page-desktop";
import { SharedRecipePageMobile } from "@/features/recipes/components/share/shared-recipe-page-mobile";
import RecipeSkeleton from "@/features/recipes/components/skeleton/recipe-skeleton";
import SharedLinkSkeleton from "@/features/recipes/components/skeleton/shared-link-skeleton";
import { SharedRecipeLoaded, SharePageProvider } from "@/features/recipes/lib/share-page-store";
import { useTranslations } from "next-intl";

import { NoRightsContext } from "@norish/shared-react/reader";
import { useSharedViewQuery } from "@norish/shared-react/recipes";
import { isNotFoundError } from "@norish/shared-react/trpc";

function SharedLinkContent({ token, recipeId }: { token: string; recipeId: string | null }) {
  const { view, isLoading, error } = useSharedViewQuery(token, recipeId);
  const t = useTranslations("common.notFound");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!view && !isLoading && isNotFoundError(error)) {
    // A dead link's kind is unknown, so its one line fits every kind.
    return <NotFoundView title={t("shareLink")} />;
  }
  if (!view) {
    // Only a cookbook's recipe is known to be a recipe before it is read.
    return recipeId === null ? <SharedLinkSkeleton /> : <RecipeSkeleton shared />;
  }
  const actions = <SharedCopyPill recipeId={recipeId} token={token} />;

  if (view.kind === "cookbook") {
    return <SharedCookbookPage actions={actions} cookbook={view.cookbook} token={token} />;
  }

  const heading = view.kind === "plannedRecipe" ? <PlannedForHeading place={view.place} /> : null;

  return (
    <SharedRecipeLoaded recipe={view.recipe}>
      <TimerTicker />
      <div className="hidden items-center justify-end gap-4 pt-4 md:flex md:px-6">
        {heading ? <div className="me-auto min-w-0">{heading}</div> : null}
        <AuthLanguageSelector />
      </div>
      <RecipePageTint dishColor={view.recipe.dishColor}>
        <SharedRecipePageDesktop key={`${token}-${recipeId}-desktop`} actions={actions} />
        <SharedRecipePageMobile
          key={`${token}-${recipeId}-mobile`}
          actions={actions}
          heading={heading}
        />
      </RecipePageTint>
    </SharedRecipeLoaded>
  );
}

/** A Share Link's page: the recipe, cookbook or planned recipe it names, or a cookbook's recipe. */
export function SharedLinkScreen({ token, recipeId }: { token: string; recipeId: string | null }) {
  return (
    <NoRightsContext value>
      <SharePageProvider recipeId={recipeId} token={token}>
        <SharedLinkContent recipeId={recipeId} token={token} />
      </SharePageProvider>
    </NoRightsContext>
  );
}
