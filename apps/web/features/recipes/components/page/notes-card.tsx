"use client";

import { NotesTextCard } from "@/features/recipes/components/read-only/section-cards";

import { useHiddenItemVisibility } from "@norish/shared-react/reader";
import { usePageRecipe } from "@norish/shared-react/recipes";

/**
 * Whether the notes section has anything to show: a stored note, for a
 * reader who has not hidden notes. The page layouts read this too, so the
 * rules they draw between sections come from the same answer the card
 * itself renders by — the same shape Recipe Provenance and Nutrition
 * Information already follow.
 */
export function useNotesSectionVisible(): boolean {
  const recipe = usePageRecipe();
  const { showNotes } = useHiddenItemVisibility();

  return Boolean(recipe?.notes) && showNotes;
}

/** The notes card, on both recipe pages. */
export default function NotesCard() {
  const recipe = usePageRecipe();
  const isVisible = useNotesSectionVisible();

  if (!recipe?.notes || !isVisible) return null;

  return <NotesTextCard notes={recipe.notes} />;
}
