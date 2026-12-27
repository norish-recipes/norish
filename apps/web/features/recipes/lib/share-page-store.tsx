"use client";

import type { ReactNode } from "react";
import { createContext, use } from "react";
import { createStore } from "zustand";

import type {
  MeasurementSystem,
  PublicRecipeViewDTO,
  PublicSharedViewDTO,
} from "@norish/shared/contracts";
import { createPageStoreContext } from "@norish/shared-react/page-store";
import {
  scaleIngredients,
  servingsShown,
  sharedMealServings,
  useSharedViewQuery,
  useSharePublicConfigQuery,
} from "@norish/shared-react/recipes";

type SharePageState = {
  token: string;
  /** The cookbook recipe read under the cookbook's link; null on the link's own page. */
  recipeId: string | null;
  /** The servings the reader picked; null shows the page's own. */
  servings: number | null;
  /** The measurement system the reader picked; null shows the one the recipe uses. */
  system: MeasurementSystem | null;
  setServings: (servings: number) => void;
  setSystem: (system: MeasurementSystem) => void;
};

/** `token`, or `token/recipeId` for a recipe of the link's cookbook: a token holds no slash. */
export function createSharePageStore(key: string) {
  const [token = "", recipeId = null] = key.split("/");

  return createStore<SharePageState>()((set) => ({
    token,
    recipeId,
    servings: null,
    system: null,
    setServings: (servings) => set({ servings }),
    setSystem: (system) => set({ system }),
  }));
}

const sharePage = createPageStoreContext("SharePageProvider", createSharePageStore);

/** Makes the shared page's store; another link or recipe starts afresh. */
export function SharePageProvider({
  token,
  recipeId,
  children,
}: {
  token: string;
  recipeId: string | null;
  children: ReactNode;
}) {
  return (
    <sharePage.Provider pageKey={recipeId ? `${token}/${recipeId}` : token}>
      {children}
    </sharePage.Provider>
  );
}

/** One slice of the shared recipe page's store; renders when that slice changes. */
export const useSharePageStore = sharePage.usePageStore;

/** What a link that shows a recipe reads as: the recipe's own link, or a planned meal's. */
type SharedRecipeView = Exclude<PublicSharedViewDTO, { kind: "cookbook" }>;

const SharedRecipeContext = createContext<SharedRecipeView | null>(null);

/** Wraps what the page draws once its recipe is read, so a piece rendering before the page sees
 * the recipe leave the cache keeps this one for that frame. */
export function SharedRecipeLoaded({
  view,
  children,
}: {
  view: SharedRecipeView;
  children: ReactNode;
}) {
  return <SharedRecipeContext value={view}>{children}</SharedRecipeContext>;
}

function useSharedRecipeView(): SharedRecipeView {
  const token = useSharePageStore((state) => state.token);
  const recipeId = useSharePageStore((state) => state.recipeId);
  const held = use(SharedRecipeContext);
  const { view } = useSharedViewQuery(token, recipeId);
  const shown = view && view.kind !== "cookbook" ? view : held;

  if (!shown) throw new Error("Shared recipe not loaded");

  return shown;
}

/** The shared recipe, for the pieces drawn inside `SharedRecipeLoaded`. */
export const useSharedRecipe = (): PublicRecipeViewDTO => useSharedRecipeView().recipe;

export function useShareUnits() {
  const token = useSharePageStore((state) => state.token);

  return useSharePublicConfigQuery(token, (config) => config.units);
}

/** The share's size words, as the rules a line's size is read by. */
export function useShareSizeRules() {
  const token = useSharePageStore((state) => state.token);
  const sizes = useSharePublicConfigQuery(token, (config) => config.sizes);

  return { sizes: new Set(sizes) };
}

/** The servings the page shows: the reader's pick, else the shared meal's, else the recipe's own. */
export function useShareServings(): number {
  const picked = useSharePageStore((state) => state.servings);
  const view = useSharedRecipeView();

  return servingsShown(picked, sharedMealServings(view) ?? view.recipe.servings);
}

/** The measurement system the page shows: the reader's pick, else the recipe's. */
export function useShareSystem(): MeasurementSystem {
  const picked = useSharePageStore((state) => state.system);
  const recipe = useSharedRecipe();

  return picked ?? recipe.systemUsed;
}

/** The systems the recipe has lines in. */
export function useShareSystems(): MeasurementSystem[] {
  const recipe = useSharedRecipe();

  return Array.from(new Set(recipe.recipeIngredients.map((line) => line.systemUsed)));
}

/** The ingredients at the servings the page shows. */
export function useShareIngredients() {
  const recipe = useSharedRecipe();
  const servings = useShareServings();

  return scaleIngredients(recipe.recipeIngredients, recipe.servings, servings);
}
