"use client";

import { NotesTextCard } from "@/features/recipes/components/read-only/section-cards";

import { usePageRecipe } from "@norish/shared-react/recipes";

/** The notes card, on both recipe pages: nothing for a recipe without notes. */
export default function NotesCard() {
  const recipe = usePageRecipe();

  if (!recipe?.notes) return null;

  return <NotesTextCard notes={recipe.notes} />;
}
