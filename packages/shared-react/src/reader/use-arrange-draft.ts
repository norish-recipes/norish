"use client";

import type {
  RecipePageColorMode,
  RecipeSection,
} from "@norish/shared/contracts/zod/device-preferences";

import type { ArrangeDraft } from "./arrange-draft";
import {
  draftColumns,
  moveSection,
  resetDraftSections,
  withDraftColumns,
  withSectionShown,
} from "./arrange-draft";
import {
  useDeviceKind,
  useDevicePreference,
  useDevicePreferencesDraft,
} from "./use-device-preference";

/**
 * Arranging the recipe page: a draft over the order, the Hidden Items and the page colour. While
 * it is open every reader below the provider sees it as if saved; `save` writes it, `cancel` drops it.
 */
export function useArrangeDraft() {
  const kind = useDeviceKind();
  const [, setDraft] = useDevicePreferencesDraft();
  const [sectionOrder, setSectionOrder] = useDevicePreference("sectionOrder");
  const [hiddenItems, setHiddenItems] = useDevicePreference("hiddenItems");
  const [recipePageColor, setRecipePageColor] = useDevicePreference("recipePageColor");
  // Draft or saved, whichever the page is showing now.
  const current: ArrangeDraft = { sectionOrder, hiddenItems, recipePageColor };

  return {
    kind,
    columns: draftColumns(kind, current),
    hiddenItems,
    recipePageColor,
    begin: () => setDraft(current),
    cancel: () => setDraft(null),
    save: () => {
      setSectionOrder(sectionOrder);
      setHiddenItems(hiddenItems);
      setRecipePageColor(recipePageColor);
      setDraft(null);
    },
    moveTo: (section: RecipeSection, column: number, index: number) =>
      setDraft(
        withDraftColumns(
          kind,
          current,
          moveSection(draftColumns(kind, current), section, column, index)
        )
      ),
    setShown: (section: RecipeSection, shown: boolean) =>
      setDraft(withSectionShown(current, section, shown)),
    setColor: (color: RecipePageColorMode) => setDraft({ ...current, recipePageColor: color }),
    reset: () => setDraft(resetDraftSections(kind, current)),
  };
}
