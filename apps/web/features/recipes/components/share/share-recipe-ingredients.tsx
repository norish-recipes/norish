"use client";

import { ReadonlyIngredientsList } from "@/features/recipes/components/read-only/readonly-ingredients-list";
import {
  useShareIngredients,
  useShareSizeRules,
  useShareSystem,
  useShareUnits,
} from "@/features/recipes/lib/share-page-store";

export function ShareRecipeIngredients() {
  const ingredients = useShareIngredients();
  const system = useShareSystem();
  const units = useShareUnits();
  const sizeRules = useShareSizeRules();

  return (
    <ReadonlyIngredientsList
      interactive
      ingredients={ingredients}
      sizeRules={sizeRules}
      systemUsed={system}
      units={units}
    />
  );
}
