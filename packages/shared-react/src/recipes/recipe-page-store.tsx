"use client";

import type { ReactNode } from "react";
import { createContext } from "react";
import { createStore } from "zustand";

import type { FullRecipeDTO, RecipeConversion } from "@norish/shared/contracts";

import { createPageStoreContext } from "../page-store";
import { NoRightsContext } from "../reader/use-permissions";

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
  setServings: (servings: number) => void;
  startConversion: (conversion: RecipeConversion, manual?: boolean) => void;
  /** Ends that conversion; a later one stays. */
  endConversion: (conversion: RecipeConversion) => void;
  /** A conversion that was rolled back drops the reader's servings with it. */
  conversionFailed: () => void;
  endManualConversion: () => void;
  setWakeLock: (wakeLock: RecipePageState["wakeLock"]) => void;
};

export function createRecipePageStore(recipeId: string) {
  return createStore<RecipePageState>()((set) => ({
    recipeId,
    servings: null,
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

/** Makes the recipe page's store; another recipe in the same page starts afresh. */
export function RecipePageProvider({
  recipeId,
  children,
}: {
  recipeId: string;
  children: ReactNode;
}) {
  return <recipePage.Provider pageKey={recipeId}>{children}</recipePage.Provider>;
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

/** The Share Link a page's recipe was shown from (`recipeId` a recipe of its cookbook). */
export type ShownLink = { token: string; recipeId: string | null };

/** The link of a recipe shown from a Share Link's view; null for one read by its id. */
export const ShownRecipeContext = createContext<ShownLink | null>(null);

/** A recipe page drawn from a Share Link's view: the page asks the server nothing about the recipe,
 * and the reader may do nothing with it but read it. */
export function ShownPageRecipe({
  recipe,
  link,
  children,
}: {
  recipe: FullRecipeDTO;
  link: ShownLink;
  children: ReactNode;
}) {
  return (
    <ShownRecipeContext value={link}>
      <NoRightsContext value>
        <LoadedPageRecipe recipe={recipe}>{children}</LoadedPageRecipe>
      </NoRightsContext>
    </ShownRecipeContext>
  );
}
