"use client";

import AmountDisplayToggle from "@/features/recipes/components/read-only/amount-display-toggle";
import {
  IngredientsCard,
  StepsCard,
  WHEN_NARROW,
  WHEN_WIDE,
} from "@/features/recipes/components/read-only/section-frame";
import SourceCard from "@/features/recipes/components/read-only/source-card";

import type { RecipeSection as RecipeSectionName, RecipeTab } from "@norish/shared-react/recipes";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { useRights } from "@norish/shared-react/reader";
import {
  useLoadedPageRecipe,
  usePageSectionContent,
  useRecipeTabs,
} from "@norish/shared-react/recipes";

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

/** The tabs of the app's page: what the reader hid and what has nothing to show draws none. */
export function usePageRecipeTabs(): RecipeTab[] {
  return useRecipeTabs({ content: usePageSectionContent() });
}

/** The app's page draws its sections here; one with nothing to show renders null, so it leaves no
 * card, heading or gap. */
export function RecipeSection({ name, kind }: { name: RecipeSectionName; kind: DeviceKind }) {
  switch (name) {
    case "ingredients":
      return <PageIngredientsCard kind={kind} />;
    case "steps":
      return <PageStepsCard />;
    case "notes":
      return <NotesCard />;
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
            <span className={WHEN_WIDE}>
              <AmountDisplayToggle />
            </span>
            {recipe.servings > 0 && <ServingsControl />}
            {recipe.systemUsed && (
              <span className={WHEN_WIDE}>
                <SystemConvertMenu />
              </span>
            )}
            <span className={WHEN_NARROW}>
              <IngredientsOptionsMenu />
            </span>
          </>
        ) : (
          <>
            {recipe.servings ? <ServingsControl /> : null}
            <IngredientsOptionsMenu />
          </>
        )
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

function PageCookbooksCard() {
  const { canUse } = useRights().of(useLoadedPageRecipe());

  return canUse ? <CookbooksCard /> : null;
}

function PageSourceCard() {
  return <SourceCard recipe={useLoadedPageRecipe()} />;
}
