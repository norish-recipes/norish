import React from "react";
import { FIT_SHEET_OPTIONS, VIEWER_OPTIONS } from "@/components/sheet-options";
import { sharedPageKey } from "@/features/recipe/hooks/use-shared-link";
import { HEADER_TITLE_STYLE } from "@/lib/header-title";
import { Stack } from "expo-router";

import { RecipePageProvider, RecipePageStores } from "@norish/shared-react/recipes";

/** The page key of the Share Link a screen was opened from. */
const pageKeyOf = (params: object | undefined) =>
  sharedPageKey(
    params && "token" in params && typeof params.token === "string" ? params.token : "",
    params && "recipeId" in params && typeof params.recipeId === "string"
      ? params.recipeId
      : undefined
  );

/** A Share Link's pages, opened from the link: the header floats over the photo or cover, as on a
 * recipe's and a cookbook's own page. A recipe's page and the viewer and Servings sheet it presents
 * share one page store, so the sheet changes the servings the page shows. */
export default function ShareLinkLayout() {
  return (
    <RecipePageStores>
      <Stack
        screenLayout={({ route, children }) => (
          <RecipePageProvider recipeId={pageKeyOf(route.params)}>{children}</RecipePageProvider>
        )}
        screenOptions={{
          title: "",
          headerTransparent: true,
          headerShadowVisible: false,
          headerTitleStyle: HEADER_TITLE_STYLE,
        }}
      >
        <Stack.Screen name="[token]/servings" options={FIT_SHEET_OPTIONS} />
        <Stack.Screen name="[token]/viewer" options={VIEWER_OPTIONS} />
        <Stack.Screen name="[token]/recipes/[recipeId]/servings" options={FIT_SHEET_OPTIONS} />
        <Stack.Screen name="[token]/recipes/[recipeId]/viewer" options={VIEWER_OPTIONS} />
      </Stack>
    </RecipePageStores>
  );
}
