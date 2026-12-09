"use client";

import { AmountDisplayToggle, SourceCard } from "@/features/recipes/components/read-only";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { RecipeSection as RecipeSectionName } from "@norish/shared/contracts/zod/device-preferences";
import { useRights } from "@norish/shared-react/reader";
import {
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";
import StarRating from "@norish/ui/star-rating";

import AddToGroceries from "./add-to-groceries-button";
import CookbooksCard from "./cookbooks-card";
import IngredientsList from "./ingredient-list";
import IngredientsOptionsMenu from "./ingredients-options-menu";
import NotesCard from "./notes-card";
import NutritionCard from "./nutrition-card";
import ProvenanceCard from "./provenance-card";
import ServingsControl from "./servings-control";
import StepsList from "./steps-list";
import SystemConvertMenu from "./system-convert-menu";

export type SectionLayout = "desktop" | "mobile";

/** The one place a Recipe Section name becomes its component. A section with nothing to show
 * renders null, so it leaves no card, heading or gap. */
export function RecipeSection({
  name,
  layout,
}: {
  name: RecipeSectionName;
  layout: SectionLayout;
}) {
  switch (name) {
    case "ingredients":
      return layout === "desktop" ? <DesktopIngredients /> : <MobileIngredients />;
    case "steps":
      return layout === "desktop" ? <DesktopSteps /> : <MobileSteps />;
    case "notes":
      return <NotesCard />;
    case "rating":
      return <RatingCard />;
    case "cookbooks":
      return <Cookbooks />;
    case "nutrition":
      return <NutritionCard />;
    case "provenance":
      return <ProvenanceCard />;
    case "source":
      return <Source />;
  }
}

function DesktopIngredients() {
  const recipe = useLoadedPageRecipe();
  const t = useTranslations("recipes.detail");

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <Card className="rounded-2xl">
      <Card.Content className="space-y-4 p-6">
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <h2 className="text-lg font-semibold">{t("ingredients")}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <AmountDisplayToggle />
            {recipe.servings > 0 && <ServingsControl />}
            {recipe.systemUsed && <SystemConvertMenu />}
          </div>
        </div>

        <IngredientsList />

        <AddToGroceries recipeId={recipe.id} />
      </Card.Content>
    </Card>
  );
}

function MobileIngredients() {
  const recipe = useLoadedPageRecipe();
  const t = useTranslations("recipes.detail");

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <Card className="rounded-2xl">
      <Card.Content className="space-y-4 p-5">
        {/* The stepper scales what is under it and the options act on it, so both sit on the list. */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t("ingredients")}</h2>
          <div className="flex shrink-0 items-center gap-1">
            {recipe.servings ? <ServingsControl /> : null}
            <IngredientsOptionsMenu />
          </div>
        </div>

        {/* The rows' highlight reaches into the card's padding, so they start where the heading does. */}
        <div className="-mx-3">
          <IngredientsList />
        </div>

        <AddToGroceries recipeId={recipe.id} />
      </Card.Content>
    </Card>
  );
}

function DesktopSteps() {
  const recipe = useLoadedPageRecipe();
  const t = useTranslations("recipes.detail");

  if (!recipe.steps?.length) return null;

  return (
    <Card className="rounded-2xl">
      <Card.Header className="flex-row items-center justify-between px-6 pt-6 text-left">
        <h2 className="text-lg font-semibold">{t("steps")}</h2>
      </Card.Header>
      <Card.Content className="px-3 pt-2 pb-4 text-left">
        <StepsList />
      </Card.Content>
    </Card>
  );
}

function MobileSteps() {
  const recipe = useLoadedPageRecipe();
  const t = useTranslations("recipes.detail");

  if (!recipe.steps?.length) return null;

  return (
    <Card className="rounded-2xl">
      <Card.Content className="space-y-4 p-5 text-left">
        <h2 className="text-lg font-semibold">{t("steps")}</h2>
        {/* As the ingredients: the step numbers line up with the heading. */}
        <div className="-mx-3">
          <StepsList />
        </div>
      </Card.Content>
    </Card>
  );
}

function RatingCard() {
  const recipe = useLoadedPageRecipe();
  const { canUse } = useRights().of(recipe);
  const { userRating, averageRating, isLoading } = useRatingQuery(recipe.id);
  const { rateRecipe, isRating } = useRatingsMutation();
  const t = useTranslations("recipes.detail");

  if (!canUse) return null;

  return (
    <Card className="rounded-2xl">
      <Card.Content className="flex flex-col items-center gap-4 p-5">
        <p className="text-muted font-medium">{t("ratingPrompt")}</p>
        <StarRating
          allowClear={userRating !== null}
          isLoading={isRating || isLoading}
          value={userRating ?? averageRating}
          onChange={(rating) => rateRecipe(recipe.id, rating)}
        />
      </Card.Content>
    </Card>
  );
}

function Cookbooks() {
  const { canUse } = useRights().of(useLoadedPageRecipe());

  return canUse ? <CookbooksCard /> : null;
}

function Source() {
  return <SourceCard recipe={useLoadedPageRecipe()} />;
}
