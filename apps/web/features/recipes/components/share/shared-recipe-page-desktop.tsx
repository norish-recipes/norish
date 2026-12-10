"use client";

import type { ReactNode } from "react";
import { ReadonlyRecipeMedia } from "@/features/recipes/components/read-only/readonly-recipe-sections";
import { RecipeColumns } from "@/features/recipes/components/read-only/recipe-tabs";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";

import { ShareRecipeHeader } from "./shared-recipe-page-mobile";
import { SharedRecipeSection, useSharedRecipeTabs } from "./shared-recipe-section";

/** `actions` floats at the column's bottom end. */
export function SharedRecipePageDesktop({ actions }: { actions: ReactNode }) {
  const recipe = useSharedRecipe();
  const tabs = useSharedRecipeTabs();

  return (
    <div className="hidden flex-1 flex-col space-y-6 px-6 pt-6 pb-10 md:flex">
      <RecipeColumns
        header={<ShareRecipeHeader kind="desktop" />}
        media={<ReadonlyRecipeMedia rounded recipe={recipe} />}
        renderSection={(name) => <SharedRecipeSection kind="desktop" name={name} />}
        // A shared page has no navbar.
        stickyClassName="top-4 max-h-[calc(100dvh-2rem)]"
        tabs={tabs}
      />
      {actions}
    </div>
  );
}
