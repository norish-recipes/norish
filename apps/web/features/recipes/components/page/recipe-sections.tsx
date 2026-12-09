"use client";

import AmountDisplayToggle from "@/features/recipes/components/read-only/amount-display-toggle";
import { IngredientsCard, StepsCard } from "@/features/recipes/components/read-only/section-cards";
import SourceCard from "@/features/recipes/components/read-only/source-card";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type {
  DeviceKind,
  RecipeSection as RecipeSectionName,
} from "@norish/shared/contracts/zod/device-preferences";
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

/** The app's page draws its sections here; one with nothing to show renders null, so it leaves no
 * card, heading or gap. */
export function RecipeSection({ name, kind }: { name: RecipeSectionName; kind: DeviceKind }) {
  switch (name) {
    case "ingredients":
      return <PageIngredientsCard kind={kind} />;
    case "steps":
      return <PageStepsCard kind={kind} />;
    case "notes":
      return <NotesCard />;
    case "rating":
      return <PageRatingCard />;
    case "cookbooks":
      return <PageCookbooksCard />;
    case "nutrition":
      return <NutritionCard />;
    case "provenance":
      return <ProvenanceCard />;
    case "source":
      return <PageSourceCard />;
  }
}

function PageIngredientsCard({ kind }: { kind: DeviceKind }) {
  const recipe = useLoadedPageRecipe();
  const desktop = kind === "desktop";

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <IngredientsCard
      // The stepper scales what is under it and the options act on it, so both sit on the list.
      controls={
        desktop ? (
          <>
            <AmountDisplayToggle />
            {recipe.servings > 0 && <ServingsControl />}
            {recipe.systemUsed && <SystemConvertMenu />}
          </>
        ) : (
          <>
            {recipe.servings ? <ServingsControl /> : null}
            <IngredientsOptionsMenu />
          </>
        )
      }
      kind={kind}
    >
      {/* The rows' highlight reaches into the card's padding, so they start where the heading does. */}
      <div className={desktop ? undefined : "-mx-3"}>
        <IngredientsList />
      </div>

      <AddToGroceries recipeId={recipe.id} />
    </IngredientsCard>
  );
}

function PageStepsCard({ kind }: { kind: DeviceKind }) {
  const recipe = useLoadedPageRecipe();

  if (!recipe.steps?.length) return null;

  return (
    <StepsCard kind={kind}>
      <StepsList />
    </StepsCard>
  );
}

function PageRatingCard() {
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

function PageCookbooksCard() {
  const { canUse } = useRights().of(useLoadedPageRecipe());

  return canUse ? <CookbooksCard /> : null;
}

function PageSourceCard() {
  return <SourceCard recipe={useLoadedPageRecipe()} />;
}
