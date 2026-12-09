"use client";

import type { ReactNode } from "react";
import RecipeHeader from "@/features/recipes/components/read-only/recipe-header";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { useActiveAllergies } from "@norish/shared-react/reader";
import {
  useLoadedPageRecipe,
  usePageServings,
  useWorkedOutNutrition,
} from "@norish/shared-react/recipes";

/** The page's header, apart from the page, so a change of servings renders only it. */
export default function PageRecipeHeader({
  kind,
  showCalories,
  actions,
}: {
  kind: DeviceKind;
  showCalories: boolean;
  actions?: ReactNode;
}) {
  const recipe = useLoadedPageRecipe();
  const servings = usePageServings();
  const { allergies, allergySet } = useActiveAllergies();
  const { nutrition: workedOut } = useWorkedOutNutrition(recipe);

  return (
    <RecipeHeader
      actions={actions}
      allergies={allergies}
      allergySet={allergySet}
      kind={kind}
      recipe={{
        ...recipe,
        servings,
        // A total worked out from the lines is restated too, as the card shows it.
        calories: recipe.calories ?? workedOut?.perServing?.calories ?? null,
      }}
      showCalories={showCalories}
    />
  );
}
