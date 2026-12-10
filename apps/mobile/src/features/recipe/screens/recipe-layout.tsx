import React from "react";
import {
  EDITOR_OPTIONS,
  FIT_SHEET_OPTIONS,
  SHEET_OPTIONS,
  VIEWER_OPTIONS,
} from "@/components/sheet-options";
import { HEADER_TITLE_STYLE } from "@/lib/header-title";
import { useMarkRecipeShown } from "@/lib/shown-recipe";
import { useSideBar } from "@/lib/window-layout";
import { Stack, useLocalSearchParams } from "expo-router";

import { useIngredientsSubscription } from "@norish/shared-react/config";
import {
  DevicePreferencesDraftProvider,
  DevicePreferencesDraftStores,
} from "@norish/shared-react/reader";
import {
  RecipePageProvider,
  RecipePageStores,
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

/** The screens that see an Arrange draft: the page it restyles and the sheet that holds it. */
const DRAFT_SCREENS: ReadonlySet<string> = new Set(["index", "arrange"]);

/** The recipe a screen of this stack shows: each route it presents names it in `id`. */
const recipeOf = (params: object | undefined, focused: string) =>
  params && "id" in params && typeof params.id === "string" ? params.id : focused;

/** The recipe route's own stack: the page and its sheets share one page store, so the Servings
 * sheet changes the servings the page shows, and the Arrange sheet's draft the sections it draws. The header is transparent over the photo. */
export function RecipeLayout() {
  // The focused recipe: Expo Router pushes a recipe linked from this page into this same stack,
  // and a layout's params follow the focused screen.
  const { id } = useLocalSearchParams<{ id: string }>();

  useMarkRecipeShown(id);
  const sideBar = useSideBar();

  // Each screen keeps its own recipe's store, so a page under a linked recipe still has its recipe.
  return (
    <RecipePageStores>
      <DevicePreferencesDraftStores>
        <RecipePageProvider recipeId={id}>
          <RecipeSubscriptions recipeId={id} />
          <ScreenKeepAwake />
          <Stack
            screenLayout={({ route, children }) => (
              <RecipePageProvider recipeId={recipeOf(route.params, id)}>
                {DRAFT_SCREENS.has(route.name) ? (
                  <DevicePreferencesDraftProvider pageKey={recipeOf(route.params, id)}>
                    {children}
                  </DevicePreferencesDraftProvider>
                ) : (
                  children
                )}
              </RecipePageProvider>
            )}
            screenOptions={{
              headerTransparent: true,
              headerShadowVisible: false,
              headerTitleStyle: HEADER_TITLE_STYLE,
              contentStyle: { paddingRight: sideBar },
            }}
          >
            {/* The page and cook mode run edge to edge and pad their own content. */}
            <Stack.Screen name="index" options={{ title: "", contentStyle: { paddingRight: 0 } }} />
            <Stack.Screen name="servings" options={FIT_SHEET_OPTIONS} />
            <Stack.Screen name="share" options={SHEET_OPTIONS} />
            <Stack.Screen name="arrange" options={SHEET_OPTIONS} />
            <Stack.Screen name="edit" options={EDITOR_OPTIONS} />
            <Stack.Screen name="viewer" options={VIEWER_OPTIONS} />
            <Stack.Screen
              name="cook"
              options={{
                headerShown: false,
                presentation: "fullScreenModal",
                contentStyle: { paddingRight: 0 },
              }}
            />
          </Stack>
        </RecipePageProvider>
      </DevicePreferencesDraftStores>
    </RecipePageStores>
  );
}
