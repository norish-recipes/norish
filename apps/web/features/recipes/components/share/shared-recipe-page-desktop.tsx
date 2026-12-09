"use client";

import type { ReactNode } from "react";
import { RecipeSection } from "@/features/recipes/components/page/recipe-sections";
import {
  ReadonlyRecipeMedia,
  ReadonlyRecipeSummary,
} from "@/features/recipes/components/read-only/readonly-recipe-sections";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";
import { Card } from "@heroui/react";

import { sharedPageSections, useDevicePreference } from "@norish/shared-react/reader";

/** `actions` floats at the column's bottom end. */
export function SharedRecipePageDesktop({ actions }: { actions: ReactNode }) {
  const recipe = useSharedRecipe();
  const [hidden] = useDevicePreference("hiddenItems");
  const [left = [], right = []] = sharedPageSections("desktop", hidden);

  return (
    <div className="hidden flex-1 flex-col space-y-6 px-6 pt-6 pb-10 md:flex">
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-2">
          <Card className="bg-surface rounded-2xl shadow-md">
            <Card.Content className="p-6">
              <ReadonlyRecipeSummary recipe={recipe} />
            </Card.Content>
          </Card>

          {left.map((name) => (
            <RecipeSection shared key={name} layout="desktop" name={name} />
          ))}
        </div>

        <div className="flex flex-col gap-6 md:col-span-1 lg:col-span-3">
          <ReadonlyRecipeMedia rounded recipe={recipe} />

          {right.map((name) => (
            <RecipeSection shared key={name} layout="desktop" name={name} />
          ))}
        </div>
      </div>
      {actions}
    </div>
  );
}
