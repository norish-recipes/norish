"use client";

import type { ReactNode } from "react";
import { ReadonlyRecipeMedia } from "@/features/recipes/components/read-only/readonly-recipe-sections";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";

import { useArrangedSections } from "@norish/shared-react/reader";

import { ShareRecipeHeader } from "./shared-recipe-page-mobile";
import { SharedRecipeSection } from "./shared-recipe-section";

/** `actions` floats at the column's bottom end. */
export function SharedRecipePageDesktop({ actions }: { actions: ReactNode }) {
  const recipe = useSharedRecipe();
  const [left = [], right = []] = useArrangedSections("desktop", { shared: true });

  return (
    <div className="hidden flex-1 flex-col space-y-6 px-6 pt-6 pb-10 md:flex">
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-2">
          <ShareRecipeHeader kind="desktop" />

          {left.map((name) => (
            <SharedRecipeSection key={name} kind="desktop" name={name} />
          ))}
        </div>

        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-3">
          <ReadonlyRecipeMedia rounded recipe={recipe} />

          {right.map((name) => (
            <SharedRecipeSection key={name} kind="desktop" name={name} />
          ))}
        </div>
      </div>
      {actions}
    </div>
  );
}
