"use client";

import { ReadonlyNutritionCard } from "@/features/recipes/components/read-only/readonly-nutrition";
import { NotesTextCard } from "@/features/recipes/components/read-only/section-cards";
import { IngredientsCard, StepsCard } from "@/features/recipes/components/read-only/section-frame";
import SourceCard from "@/features/recipes/components/read-only/source-card";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";

import type { RecipeSection as RecipeSectionName } from "@norish/shared-react/reader";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import { ShareRecipeControls } from "./share-recipe-controls";
import { ShareRecipeIngredients } from "./share-recipe-ingredients";
import { ShareRecipeSteps } from "./share-recipe-steps";

/** A share link's sections: no rating, cookbooks or provenance, and the shared recipe is what it
 * reads. One with nothing to show renders null. */
export function SharedRecipeSection({ name, kind }: { name: RecipeSectionName; kind: DeviceKind }) {
  switch (name) {
    case "ingredients":
      return <SharedIngredientsCard kind={kind} />;
    case "steps":
      return <SharedStepsCard />;
    case "notes":
      return <SharedNotesCard />;
    case "nutrition":
      return <SharedNutritionCard />;
    case "source":
      return <SharedSourceCard />;
    case "rating":
    case "cookbooks":
    case "provenance":
      return null;
  }
}

function SharedIngredientsCard({ kind }: { kind: DeviceKind }) {
  const recipe = useSharedRecipe();

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <IngredientsCard controls={<ShareRecipeControls />} kind={kind}>
      <ShareRecipeIngredients />
    </IngredientsCard>
  );
}

function SharedStepsCard() {
  const recipe = useSharedRecipe();

  if (recipe.steps.length === 0) return null;

  return (
    <StepsCard>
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
