"use client";

import ClassificationCard from "@/features/recipes/components/read-only/classification-card";
import CreditsCard from "@/features/recipes/components/read-only/credits-card";
import { ReadonlyNutritionCard } from "@/features/recipes/components/read-only/readonly-nutrition";
import { NotesTextCard } from "@/features/recipes/components/read-only/section-cards";
import { IngredientsCard, StepsCard } from "@/features/recipes/components/read-only/section-frame";
import { useSharedRecipe } from "@/features/recipes/lib/share-page-store";

import type { RecipeField, RecipeTab, RecipeTabSection } from "@norish/shared-react/recipes";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { nutritionValues, recipeSectionContent, useRecipeTabs } from "@norish/shared-react/recipes";

import { ShareRecipeControls } from "./share-recipe-controls";
import { ShareRecipeIngredients } from "./share-recipe-ingredients";
import { ShareRecipeSteps } from "./share-recipe-steps";

/** The tabs of a shared recipe. A link shows no rating, cookbooks, provenance or author. */
export function useSharedRecipeTabs(): RecipeTab[] {
  const recipe = useSharedRecipe();

  return useRecipeTabs({
    shared: true,
    content: { ...recipeSectionContent(recipe), nutrition: nutritionValues(recipe, 1).hasData },
  });
}

/** A share link's sections, read from the shared recipe: no origin card. One with nothing to show
 * renders null. */
export function SharedRecipeSection({
  section,
  kind,
}: {
  section: RecipeTabSection;
  kind: DeviceKind;
}) {
  const { name, fields } = section;

  switch (name) {
    case "ingredients":
      return <SharedIngredientsCard kind={kind} />;
    case "steps":
      return <SharedStepsCard />;
    case "notes":
      return <SharedNotesCard />;
    case "nutrition":
      return <SharedNutritionCard />;
    case "classification":
      return <SharedClassificationCard fields={fields} />;
    case "credits":
      return <SharedCreditsCard fields={fields} />;
    case "origin":
      return null;
  }
}

function SharedIngredientsCard({ kind }: { kind: DeviceKind }) {
  const recipe = useSharedRecipe();

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <IngredientsCard controls={<ShareRecipeControls kind={kind} />} kind={kind}>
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

function SharedClassificationCard({ fields }: { fields: RecipeField[] }) {
  return <ClassificationCard fields={fields} recipe={useSharedRecipe()} />;
}

function SharedCreditsCard({ fields }: { fields: RecipeField[] }) {
  return <CreditsCard fields={fields} recipe={useSharedRecipe()} />;
}
