"use client";

import type {
  DeviceKind,
  RecipePageColorMode,
  RecipeSection,
} from "@norish/shared/contracts/zod/device-preferences";

import type { ArrangeDraft } from "./arrange-draft";
import { shouldPreserveOptimisticUpdate } from "../offline/optimistic-updates";
import { usePlatform } from "../platform";
import {
  changesToSave,
  draftColumns,
  moveSection,
  resetDraftSections,
  withDraftColumns,
  withSectionShown,
} from "./arrange-draft";
import {
  useDeviceKind,
  useDevicePreferencesLoaded,
  useDevicePreferencesWrite,
  useStoredDevicePreference,
} from "./use-device-preference";
import { useDraft, useDraftStoreApi } from "./use-device-preferences-draft";

/**
 * Arranging the recipe page as `pageKind` draws it, as a draft every reader below the provider sees
 * as if saved. It begins only once the stored choices have loaded; `save` resolves false if refused.
 */
export function useArrangeDraft(pageKind: DeviceKind) {
  const store = useDraftStoreApi();
  const draft = useDraft();
  const loaded = useDevicePreferencesLoaded();
  const kind = useDeviceKind();
  const { mutateAsync } = useDevicePreferencesWrite();
  const { showError } = usePlatform();
  const [sectionOrder] = useStoredDevicePreference("sectionOrder");
  const [hiddenItems] = useStoredDevicePreference("hiddenItems");
  const [recipePageColor] = useStoredDevicePreference("recipePageColor");
  const stored: ArrangeDraft = { sectionOrder, hiddenItems, recipePageColor };
  const current: ArrangeDraft = { ...stored, ...draft };
  // From the store at call time, so two edits before a render both count.
  const now = (): ArrangeDraft => ({ ...stored, ...store.getState().draft });
  const edit = (next: ArrangeDraft) => {
    if (store.getState().base) store.setState({ draft: next });
  };
  const close = () => store.setState({ base: null, draft: null, reset: false });

  return {
    pageKind,
    loaded,
    columns: draftColumns(pageKind, current),
    hiddenItems: current.hiddenItems,
    recipePageColor: current.recipePageColor,
    begin: () => {
      if (loaded) store.setState({ base: stored, draft: stored, reset: false });
    },
    cancel: close,
    save: async (): Promise<boolean> => {
      const { base, reset } = store.getState();

      if (!base) return true;
      const changes = changesToSave(pageKind, base, now(), stored, reset);

      if (Object.keys(changes).length > 0) {
        try {
          await mutateAsync({ kind, preferences: changes });
        } catch (error) {
          // Queued in the Outbox is saved; anything else keeps the draft open.
          if (!shouldPreserveOptimisticUpdate(error)) {
            showError(error, "recipe:arrange");

            return false;
          }
        }
      }
      close();

      return true;
    },
    moveTo: (section: RecipeSection, column: number, index: number) => {
      const next = now();

      edit(
        withDraftColumns(
          pageKind,
          next,
          moveSection(draftColumns(pageKind, next), section, column, index)
        )
      );
    },
    setShown: (section: RecipeSection, shown: boolean) =>
      edit(withSectionShown(now(), section, shown)),
    setColor: (color: RecipePageColorMode) => edit({ ...now(), recipePageColor: color }),
    reset: () => {
      if (store.getState().base) {
        store.setState({ draft: resetDraftSections(pageKind, now()), reset: true });
      }
    },
  };
}
