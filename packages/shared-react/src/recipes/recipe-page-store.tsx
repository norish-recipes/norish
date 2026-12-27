"use client";

import type { ReactNode } from "react";
import { createContext, useLayoutEffect, useRef } from "react";
import { createStore } from "zustand";

import type {
  FullRecipeDTO,
  PublicRecipeViewDTO,
  RecipeConversion,
} from "@norish/shared/contracts";

import { createPageStoreContext } from "../page-store";
import { NoRightsContext } from "../reader/use-permissions";
import { sharedRecipeAsPage } from "./shared-recipe-as-page";

/** Whether two conversions ask the same of the same recipe version. */
export const sameConversion = (a: RecipeConversion, b: RecipeConversion) =>
  a.target === b.target && a.withAI === b.withAI && a.version === b.version;

export type RecipePageState = {
  recipeId: string;
  /** The servings the reader picked; null shows the recipe's own. */
  servings: number | null;
  /** The conversion on its way, until the recipe shows it. */
  conversion: RecipeConversion | null;
  /** The conversion picked by hand, until the server's recipe settles it. */
  manualConversion: RecipeConversion | null;
  /** The screen wake lock: off, asked for by the reader, or held once the browser grants it. */
  wakeLock: "off" | "asked" | "held";
  setServings: (servings: number | null) => void;
  startConversion: (conversion: RecipeConversion, manual?: boolean) => void;
  /** Ends that conversion; a later one stays. */
  endConversion: (conversion: RecipeConversion) => void;
  /** A conversion that was rolled back drops the reader's servings with it. */
  conversionFailed: () => void;
  endManualConversion: () => void;
  setWakeLock: (wakeLock: RecipePageState["wakeLock"]) => void;
};

export function createRecipePageStore(recipeId: string, startServings?: number) {
  return createStore<RecipePageState>()((set) => ({
    recipeId,
    servings: startServings ?? null,
    conversion: null,
    manualConversion: null,
    wakeLock: "off",
    setServings: (servings) => set({ servings }),
    startConversion: (conversion, manual = false) =>
      set(manual ? { conversion, manualConversion: conversion } : { conversion }),
    endConversion: (conversion) =>
      set((state) => (state.conversion === conversion ? { conversion: null } : state)),
    conversionFailed: () => set({ conversion: null, manualConversion: null, servings: null }),
    endManualConversion: () => set({ manualConversion: null }),
    setWakeLock: (wakeLock) => set({ wakeLock }),
  }));
}

const recipePage = createPageStoreContext("RecipePageProvider", createRecipePageStore);

/** A page's opening: a store already made (same recipe, another meal) starts at these servings. */
function OpenAtServings({ servings }: { servings: number | null }) {
  "use memo";

  const setServings = recipePage.usePageStore((state) => state.setServings);
  // Once per opening, so a page only hidden and shown again keeps what the reader picked.
  const opened = useRef<number | null | undefined>(undefined);

  useLayoutEffect(() => {
    if (opened.current === servings) return;
    opened.current = servings;
    setServings(servings);
  }, [servings, setServings]);

  return null;
}

/** Makes the recipe page's store; another recipe in the same page starts afresh. `servings`, a
 * Planned Meal's, is where its servings start: page state only, the recipe is not written. */
export function RecipePageProvider({
  recipeId,
  servings,
  opens = false,
  children,
}: {
  recipeId: string;
  servings?: number;
  /** A page, not one of its sheets: its servings start afresh at `servings` or the recipe's. */
  opens?: boolean;
  children: ReactNode;
}) {
  return (
    <recipePage.Provider pageKey={recipeId} seed={servings}>
      {opens ? <OpenAtServings servings={servings ?? null} /> : null}
      {children}
    </recipePage.Provider>
  );
}

/** Shares a recipe's store between the screens below that show it, while other recipes keep theirs. */
export const RecipePageStores = recipePage.SharedStores;

export const useRecipePageStoreApi = recipePage.usePageStoreApi;

/** One slice of the recipe page's store; renders when that slice changes. */
export const useRecipePageStore = recipePage.usePageStore;

/** The recipe the page's gate rendered with. */
export const LoadedRecipeContext = createContext<FullRecipeDTO | null>(null);

/** Wraps what a gate draws once its recipe is read: a piece that renders before the gate sees
 * the recipe gone keeps this one for that frame, instead of throwing. */
export function LoadedPageRecipe({
  recipe,
  children,
}: {
  recipe: FullRecipeDTO;
  children: ReactNode;
}) {
  return <LoadedRecipeContext value={recipe}>{children}</LoadedRecipeContext>;
}

/** The Share Link a page's recipe was shown from (`recipeId` a recipe of its cookbook), and the
 * server it names. */
export type ShownLink = { token: string; recipeId: string | null; server: string };

/** What a recipe page offers, and where what it shows comes from. */
export type RecipePageAbilities = {
  /** The Share Link that handed the page its recipe, whose Save the header offers; null for a
   * recipe the page reads by its id. */
  link: ShownLink | null;
  /** Step timers, which the device keeps, and notifies of, under the recipe's id. */
  timers: boolean;
  /** Converting the measurements, which rewrites the recipe. */
  conversion: boolean;
  /** Each line's icon address by `lineIconKey`, as the read supplied them; null reads each food's. */
  icons: ReadonlyMap<string, string | null> | null;
  /** What the servings start at, a shared Planned Meal's; without it, the recipe's own. */
  servings?: number;
};

export const RecipePageAbilitiesContext = createContext<RecipePageAbilities>({
  link: null,
  timers: true,
  conversion: true,
  icons: null,
});

/** The key a line's icon address is kept under. */
export const lineIconKey = (line: { systemUsed: string; order: number }) =>
  `${line.systemUsed}:${line.order}`;

/** A recipe page drawn from a Share Link's view under `id`, the page's key: the page asks the
 * server nothing about the recipe, shows the icons the view names, and offers only reading it. */
export function ShownPageRecipe({
  view,
  id,
  link,
  servings,
  children,
}: {
  view: PublicRecipeViewDTO;
  id: string;
  link: ShownLink;
  /** A shared Planned Meal's; see `sharedMealServings`. */
  servings?: number;
  children: ReactNode;
}) {
  const icons = new Map(view.recipeIngredients.map((line) => [lineIconKey(line), line.icon]));

  return (
    <RecipePageAbilitiesContext value={{ link, timers: false, conversion: false, icons, servings }}>
      <NoRightsContext value>
        <LoadedPageRecipe recipe={sharedRecipeAsPage(view, id)}>{children}</LoadedPageRecipe>
      </NoRightsContext>
    </RecipePageAbilitiesContext>
  );
}
