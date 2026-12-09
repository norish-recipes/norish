"use client";

import type {
  DeviceKind,
  RecipePageColorMode,
  RecipeSection,
} from "@norish/shared/contracts/zod/device-preferences";

import type { ArrangeDraft } from "./arrange-draft";
import {
  changesToSave,
  draftColumns,
  moveSection,
  resetDraftSections,
  withDraftColumns,
  withSectionShown,
} from "./arrange-draft";
import { useStoredDevicePreference } from "./use-device-preference";
import { useDraft, useDraftStoreApi } from "./use-device-preferences-draft";

/**
 * Arranging the recipe page as `pageKind` draws it (a phone's one list, or left and right): a draft
 * over the order, the Hidden Items and the page colour. While it is open every reader below the
 * provider sees it as if saved; `save` writes what changed, `cancel` drops it.
 */
export function useArrangeDraft(pageKind: DeviceKind) {
  const store = useDraftStoreApi();
  const draft = useDraft();
  const [sectionOrder, setSectionOrder] = useStoredDevicePreference("sectionOrder");
  const [hiddenItems, setHiddenItems] = useStoredDevicePreference("hiddenItems");
  const [recipePageColor, setRecipePageColor] = useStoredDevicePreference("recipePageColor");
  const stored: ArrangeDraft = { sectionOrder, hiddenItems, recipePageColor };
  // Draft or stored, whichever the page is showing now.
  const current: ArrangeDraft = { ...stored, ...draft };
  const edit = (next: ArrangeDraft) => store.setState({ draft: next });

  return {
    pageKind,
    columns: draftColumns(pageKind, current),
    hiddenItems: current.hiddenItems,
    recipePageColor: current.recipePageColor,
    begin: () => store.setState({ base: stored, draft: stored }),
    cancel: () => store.setState({ base: null, draft: null }),
    save: () => {
      const { base } = store.getState();
      const changes = base ? changesToSave(pageKind, base, current, stored) : {};

      if (changes.sectionOrder) setSectionOrder(changes.sectionOrder);
      if (changes.hiddenItems) setHiddenItems(changes.hiddenItems);
      if (changes.recipePageColor) setRecipePageColor(changes.recipePageColor);
      store.setState({ base: null, draft: null });
    },
    moveTo: (section: RecipeSection, column: number, index: number) =>
      edit(
        withDraftColumns(
          pageKind,
          current,
          moveSection(draftColumns(pageKind, current), section, column, index)
        )
      ),
    setShown: (section: RecipeSection, shown: boolean) =>
      edit(withSectionShown(current, section, shown)),
    setColor: (color: RecipePageColorMode) => edit({ ...current, recipePageColor: color }),
    reset: () => edit(resetDraftSections(pageKind, current)),
  };
}
