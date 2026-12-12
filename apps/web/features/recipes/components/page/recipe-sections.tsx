"use client";

import AmountDisplayToggle from "@/features/recipes/components/read-only/amount-display-toggle";
import ClassificationCard from "@/features/recipes/components/read-only/classification-card";
import CreditsCard from "@/features/recipes/components/read-only/credits-card";
import {
  IngredientControls,
  IngredientsCard,
  StepsCard,
} from "@/features/recipes/components/read-only/section-frame";

import type { RecipeField, RecipeTab, RecipeTabSection } from "@norish/shared-react/recipes";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import {
  useLoadedPageRecipe,
  usePageSectionContent,
  useRecipeTabs,
} from "@norish/shared-react/recipes";

import AddToGroceries from "./add-to-groceries-button";
import CookbooksRow from "./cookbooks-row";
import IngredientsList from "./ingredient-list";
import IngredientsOptionsMenu from "./ingredients-options-menu";
import NotesCard from "./notes-card";
import NutritionCard from "./nutrition-card";
import ProvenanceCard from "./provenance-card";
import ServingsControl from "./servings-control";
import StepsList from "./steps-list";
import SystemConvertMenu from "./system-convert-menu";

/** The tabs of the app's page: what the reader hid and what has nothing to show draws none. */
export function usePageRecipeTabs(): RecipeTab[] {
  return useRecipeTabs({ content: usePageSectionContent() });
}

/** The app's page draws its sections here; one with nothing to show renders null, so it leaves no
 * card, heading or gap. */
export function RecipeSection({ section, kind }: { section: RecipeTabSection; kind: DeviceKind }) {
  const { name, fields } = section;

  switch (name) {
    case "ingredients":
      return <PageIngredientsCard kind={kind} />;
    case "steps":
      return <PageStepsCard />;
    case "notes":
      return <NotesCard fields={fields} />;
    case "nutrition":
      return <NutritionCard />;
    case "classification":
      return <PageClassificationCard fields={fields} />;
    case "origin":
      return <ProvenanceCard fields={fields} />;
    case "credits":
      return <PageCreditsCard fields={fields} />;
  }
}

function PageIngredientsCard({ kind }: { kind: DeviceKind }) {
  const recipe = useLoadedPageRecipe();

  if (recipe.recipeIngredients.length === 0) return null;

  return (
    <IngredientsCard
      // The stepper scales what is under it and the options act on it, so both sit on the list.
      controls={
        <IngredientControls
          amounts={<AmountDisplayToggle />}
          kind={kind}
          options={<IngredientsOptionsMenu />}
          servings={recipe.servings > 0 ? <ServingsControl /> : null}
          system={recipe.systemUsed ? <SystemConvertMenu /> : null}
        />
      }
      footer={<AddToGroceries recipeId={recipe.id} />}
      kind={kind}
    >
      <IngredientsList />
    </IngredientsCard>
  );
}

function PageStepsCard() {
  const recipe = useLoadedPageRecipe();

  if (!recipe.steps?.length) return null;

  return (
    <StepsCard>
      <StepsList />
    </StepsCard>
  );
}

function PageClassificationCard({ fields }: { fields: RecipeField[] }) {
  return <ClassificationCard fields={fields} recipe={useLoadedPageRecipe()} />;
}

function PageCreditsCard({ fields }: { fields: RecipeField[] }) {
  return (
    <CreditsCard
      cookbooks={fields.includes("cookbooks") ? <CookbooksRow /> : null}
      fields={fields}
      recipe={useLoadedPageRecipe()}
    />
  );
}
