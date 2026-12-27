import React from "react";
import {
  EDITOR_OPTIONS,
  FIT_SHEET_OPTIONS,
  SHEET_OPTIONS,
  VIEWER_OPTIONS,
} from "@/components/sheet-options";
import { HEADER_TITLE_STYLE } from "@/lib/header-title";
import { useMarkRecipeShown } from "@/lib/shown-recipe";
import { useSideBarScreens } from "@/lib/window-layout";
import { Stack, useLocalSearchParams } from "expo-router";

import { useIngredientsSubscription } from "@norish/shared-react/config";
import {
  RecipePageProvider,
  RecipePageStores,
  servingsParam,
  useRecipeEnrichmentSubscription,
  useRecipeSubscription,
  useShareLinkSubscription,
} from "@norish/shared-react/recipes";

import { ScreenKeepAwake } from "../components/screen-keep-awake";

/** What the page keeps current: the recipe, its shares, its enrichment and the foods' icons. */
function RecipeSubscriptions({ recipeId }: { recipeId: string }) {
  useRecipeSubscription(recipeId);
  useShareLinkSubscription({ kind: "recipe", id: recipeId });
  useRecipeEnrichmentSubscription(recipeId);
  useIngredientsSubscription();

  return null;
}

/** The recipe a screen of this stack shows: each route it presents names it in `id`. */
const recipeOf = (params: object | undefined, focused: string) =>
  params && "id" in params && typeof params.id === "string" ? params.id : focused;

/** The recipe route's own stack: the page and its sheets share one page store, so the Servings
 * sheet changes the servings the page shows. The header is transparent over the photo. */
export function RecipeLayout() {
  // The focused recipe: Expo Router pushes a recipe linked from this page into this same stack,
  // and a layout's params follow the focused screen.
  const { id, servings } = useLocalSearchParams<{ id: string; servings?: string }>();

  useMarkRecipeShown(id);
  const sideBarScreens = useSideBarScreens();

  // Each screen keeps its own recipe's store, so a page under a linked recipe still has its recipe.
  return (
    <RecipePageStores>
      <RecipePageProvider recipeId={id} servings={servingsParam(servings)}>
        <RecipeSubscriptions recipeId={id} />
        <ScreenKeepAwake />
        <Stack
          screenLayout={({ route, children }) => (
            <RecipePageProvider
              recipeId={recipeOf(route.params, id)}
              opens={route.name === "index"}
              // Opened from a Planned Meal, at its servings.
              servings={servingsParam((route.params as { servings?: string })?.servings)}
            >
              {children}
            </RecipePageProvider>
          )}
          screenOptions={{
            headerTransparent: true,
            headerShadowVisible: false,
            headerTitleStyle: HEADER_TITLE_STYLE,
            ...sideBarScreens.padded,
          }}
        >
          <Stack.Screen name="index" options={{ title: "", ...sideBarScreens.edgeToEdge }} />
          <Stack.Screen name="servings" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="share" options={SHEET_OPTIONS} />
          <Stack.Screen name="edit" options={EDITOR_OPTIONS} />
          <Stack.Screen name="viewer" options={VIEWER_OPTIONS} />
          <Stack.Screen
            name="cook"
            options={{
              headerShown: false,
              presentation: "fullScreenModal",
              ...sideBarScreens.edgeToEdge,
            }}
          />
        </Stack>
      </RecipePageProvider>
    </RecipePageStores>
  );
}
