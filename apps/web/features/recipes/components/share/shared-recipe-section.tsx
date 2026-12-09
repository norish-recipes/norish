"use client";

import { ReadonlyNutritionCard } from "@/features/recipes/components/read-only/readonly-nutrition";
import { ReadonlyRecipeNotes } from "@/features/recipes/components/read-only/readonly-recipe-sections";
import SourceCard from "@/features/recipes/components/read-only/source-card";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { RecipeSection } from "@norish/shared/contracts/zod/device-preferences";

import { ShareRecipeControls } from "./share-recipe-controls";
import { ShareRecipeIngredients } from "./share-recipe-ingredients";
import { ShareRecipeSteps } from "./share-recipe-steps";

/** The share page's one place a Recipe Section name becomes its component; one with nothing to
 * show, and one a signed-out reader has no use for, renders null. */
export function SharedRecipeSection({
  name,
  layout,
}: {
  name: RecipeSection;
  layout: "desktop" | "mobile";
}) {
  const t = useTranslations("recipes.detail");
  const recipe = useSharedRecipe();
  const desktop = layout === "desktop";
  const card = desktop ? "bg-surface rounded-2xl shadow-md" : "rounded-2xl";

  switch (name) {
    case "ingredients":
      if (recipe.recipeIngredients.length === 0) return null;

      return (
        <Card className={card}>
          <Card.Content className={desktop ? "space-y-4 p-6" : "space-y-4 p-5"}>
            <div
              className={
                desktop
                  ? "flex flex-col justify-between gap-4 xl:flex-row xl:items-center"
                  : "flex flex-wrap items-center justify-between gap-2"
              }
            >
              <h2 className="text-lg font-semibold">{t("ingredients")}</h2>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <ShareRecipeControls />
              </div>
            </div>
            <ShareRecipeIngredients />
          </Card.Content>
        </Card>
      );
    case "steps":
      if (recipe.steps.length === 0) return null;

      return (
        <Card className={card}>
          {desktop ? (
            <>
              <Card.Header className="px-6 pt-6">
                <h2 className="text-lg font-semibold">{t("steps")}</h2>
              </Card.Header>
              <Card.Content className="px-3 pt-2 pb-4">
                <ShareRecipeSteps />
              </Card.Content>
            </>
          ) : (
            <Card.Content className="space-y-4 p-5 text-left">
              <h2 className="text-lg font-semibold">{t("steps")}</h2>
              <ShareRecipeSteps />
            </Card.Content>
          )}
        </Card>
      );
    case "notes":
      if (!recipe.notes) return null;

      return (
        <Card className={card}>
          {desktop ? (
            <>
              <Card.Header className="px-6 pt-6">
                <h2 className="text-lg font-semibold">{t("notes")}</h2>
              </Card.Header>
              <Card.Content className="p-6 pt-0">
                <ReadonlyRecipeNotes notes={recipe.notes} />
              </Card.Content>
            </>
          ) : (
            <Card.Content className="space-y-4 p-5">
              <h2 className="text-lg font-semibold">{t("notes")}</h2>
              <ReadonlyRecipeNotes notes={recipe.notes} />
            </Card.Content>
          )}
        </Card>
      );
    case "nutrition":
      return <ReadonlyNutritionCard recipe={recipe} />;
    case "source":
      return <SourceCard recipe={recipe} />;
    default:
      return null;
  }
}
