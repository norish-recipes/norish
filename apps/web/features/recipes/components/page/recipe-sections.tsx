"use client";

import { AmountDisplayToggle, SourceCard } from "@/features/recipes/components/read-only";
import { ReadonlyNutritionCard } from "@/features/recipes/components/read-only/readonly-nutrition";
import {
  IngredientsCard,
  NotesTextCard,
  StepsCard,
} from "@/features/recipes/components/read-only/section-cards";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";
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

import { ShareRecipeControls } from "../share/share-recipe-controls";
import { ShareRecipeIngredients } from "../share/share-recipe-ingredients";
import { ShareRecipeSteps } from "../share/share-recipe-steps";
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

/** The app's page and a share link draw their sections here. A section with nothing to show renders
 * null, so it leaves no card, heading or gap; `shared` is the signed-out link, which has no rating
 * or cookbooks, carries no provenance, and reads the shared recipe rather than a loaded one. */
export function RecipeSection({
  name,
  layout,
  shared = false,
}: {
  name: RecipeSectionName;
  layout: DeviceKind;
  shared?: boolean;
}) {
  switch (name) {
    case "ingredients":
      return shared ? (
        <SharedIngredientsCard layout={layout} />
      ) : (
        <PageIngredientsCard layout={layout} />
      );
    case "steps":
      return shared ? <SharedStepsCard layout={layout} /> : <PageStepsCard layout={layout} />;
    case "notes":
      return shared ? <SharedNotesCard /> : <NotesCard />;
    case "rating":
      return shared ? null : <PageRatingCard />;
    case "cookbooks":
      return shared ? null : <PageCookbooksCard />;
    case "nutrition":
      return shared ? <SharedNutritionCard /> : <NutritionCard />;
    case "provenance":
      return shared ? null : <ProvenanceCard />;
    case "source":
      return shared ? <SharedSourceCard /> : <PageSourceCard />;
  }
}

function PageIngredientsCard({ layout }: { layout: DeviceKind }) {
  const recipe = useLoadedPageRecipe();
  const desktop = layout === "desktop";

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
      layout={layout}
    >
      {/* The rows' highlight reaches into the card's padding, so they start where the heading does. */}
      <div className={desktop ? undefined : "-mx-3"}>
        <IngredientsList />
      </div>

      <AddToGroceries recipeId={recipe.id} />
    </IngredientsCard>
  );
}

function SharedIngredientsCard({ layout }: { layout: DeviceKind }) {
  const recipe = useSharedRecipe();

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <IngredientsCard controls={<ShareRecipeControls />} layout={layout}>
      <ShareRecipeIngredients />
    </IngredientsCard>
  );
}

function PageStepsCard({ layout }: { layout: DeviceKind }) {
  const recipe = useLoadedPageRecipe();

  if (!recipe.steps?.length) return null;

  return (
    <StepsCard layout={layout}>
      <StepsList />
    </StepsCard>
  );
}

function SharedStepsCard({ layout }: { layout: DeviceKind }) {
  const recipe = useSharedRecipe();

  if (recipe.steps.length === 0) return null;

  return (
    <StepsCard layout={layout}>
      <ShareRecipeSteps />
    </StepsCard>
  );
}

function SharedNotesCard() {
  const { notes } = useSharedRecipe();

  return notes ? <NotesTextCard notes={notes} /> : null;
}

function SharedNutritionCard() {
  return <ReadonlyNutritionCard recipe={useSharedRecipe()} />;
}

function SharedSourceCard() {
  return <SourceCard recipe={useSharedRecipe()} />;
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
