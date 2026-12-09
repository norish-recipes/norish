"use client";

import type { ReactNode } from "react";
import { createStore, useStore } from "zustand";

import type { DevicePreferences } from "@norish/shared/contracts/zod/device-preferences";

import type { ArrangeDraft } from "./arrange-draft";
import { createPageStoreContext } from "../page-store";

type DraftState = {
  /** The stored values the draft started from; null while nothing is being arranged. */
  base: ArrangeDraft | null;
  draft: Partial<DevicePreferences> | null;
  /** Reset was pressed: Save writes the defaults over whatever is stored by then. */
  reset: boolean;
};

const createDraftStore = () =>
  createStore<DraftState>()(() => ({ base: null, draft: null, reset: false }));

const page = createPageStoreContext("DevicePreferencesDraftProvider", createDraftStore);

/** Per recipe page: another page starts without the draft. Below it a draft can stand over the
 * reader's own choices, read as if saved but never written. */
export function DevicePreferencesDraftProvider({
  pageKey,
  children,
}: {
  pageKey: string;
  children: ReactNode;
}) {
  return <page.Provider pageKey={pageKey}>{children}</page.Provider>;
}

/** Shares a recipe's draft between the screens below that show it (the page and its Arrange sheet). */
export const DevicePreferencesDraftStores = page.SharedStores;

/** The draft store of this page, for the panel that edits it. */
export const useDraftStoreApi = page.usePageStoreApi;

/** The whole draft, for the panel that edits it; renders on each change. */
export const useDraft = () => page.usePageStore((state) => state.draft);

/** The draft of one key, or undefined with no draft (or no provider); renders on that key only. */
export function useDraftedPreference<K extends keyof DevicePreferences>(
  key: K
): DevicePreferences[K] | undefined {
  const store = page.useOptionalPageStoreApi();

  return useStore(store ?? noDraft, (state) => state.draft?.[key]);
}

const noDraft = createDraftStore();
