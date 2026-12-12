import type { ComponentRef } from "react";
import React, { useRef, useState } from "react";
import { View } from "react-native";
import Animated, { useAnimatedRef, useScrollOffset, useSharedValue } from "react-native-reanimated";
import { EmptyCard } from "@/components/empty-card";
import { ScreenHeader } from "@/components/screen-header";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { useBackHeaderItem } from "@/lib/back-header-item";
import { useHomeIndicator } from "@/lib/home-indicator";
import { useText } from "@/lib/i18n/use-text";
import { tabListBottomInset } from "@/lib/tab-bar-placement";
import { useSideBar, useWindowLayout } from "@/lib/window-layout";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Skeleton, useThemeColor } from "heroui-native";

import {
  useDevicePreference,
  useHiddenItemVisibility,
  useRights,
} from "@norish/shared-react/reader";
import {
  LoadedPageRecipe,
  useAutoConversion,
  useFavoritesMutation,
  useLoadedPageRecipe,
  usePageAbilities,
  useRecipeQuery,
} from "@norish/shared-react/recipes";

import type { PaneRow } from "../components/pinned-pane";
import { PrefetchIngredientIcons } from "../components/ingredient-icon-prefetch";
import { PinnedPane } from "../components/pinned-pane";
import { RecipeHeader } from "../components/recipe-header";
import { HERO_HEIGHT, HERO_OVERLAP, heroPhoto, RecipeHero } from "../components/recipe-hero";
import { RecipeNotFound } from "../components/recipe-not-found";
import { RecipeTabs } from "../components/recipe-tabs";
import { TintContext } from "../components/tint";
import { useRecipeHeaderItems } from "../hooks/use-recipe-menu";
import { dishTint } from "../utils/dish-tint";
import { heroItems } from "../utils/hero-items";

export function RecipeSkeleton() {
  const sideBar = useSideBar();

  return (
    <View className="bg-background flex-1" testID="recipe-skeleton">
      <Skeleton className="w-full rounded-none" style={{ height: HERO_HEIGHT - 48 }} />
      <View className="items-center gap-3 px-5 pt-4" style={{ marginRight: sideBar }}>
        <Skeleton className="h-[38px] w-64 rounded-lg" />
        <Skeleton className="h-[52px] w-full rounded-full" />
        <Skeleton className="h-11 w-full rounded-full" />
        <Skeleton className="h-60 w-full rounded-3xl" />
      </View>
    </View>
  );
}

/** Converts the page's recipe to the reader's system, as the reader's choice asks. */
function AutoConversion() {
  useAutoConversion();

  return null;
}

/** The recipe read from the Warm Set or the server, or shown from a Share Link (`shared`, headed by
 * `heading`). */
export function RecipePage({
  heading,
  shared = false,
}: {
  heading?: React.ReactNode;
  shared?: boolean;
}) {
  const recipe = useLoadedPageRecipe();
  const homeIndicator = useHomeIndicator();
  const { sideBar, unfolded, columns, recipeHero } = useWindowLayout();
  const scheme = useResolvedColorScheme();
  const [colorMode] = useDevicePreference("recipePageColor");
  const { canUse } = useRights().of(recipe);
  const visibility = useHiddenItemVisibility();
  const showFavorites = visibility.showFavorites && canUse;
  const { toggleFavorite } = useFavoritesMutation();
  const [background] = useThemeColor(["background"] as const);
  const headerItems = useRecipeHeaderItems();
  const tint = colorMode === "dish" ? dishTint(recipe.dishColor, scheme) : null;
  const { conversion, icons } = usePageAbilities();
  const headerHeight = useHeaderHeight();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrolled = useScrollOffset(scrollRef);
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const pinnedRow = useSharedValue<PaneRow>({ top: 0, height: 0 });
  const [titleBlockHeight, setTitleBlockHeight] = useState(0);
  const heroHeight = recipeHero(titleBlockHeight, heroPhoto(heroItems(recipe).length > 0));
  const bottomInset = tabListBottomInset(homeIndicator);
  const gutter = columns.right.left - columns.left.left - columns.left.width;
  const pageColor = tint?.page ?? background;
  const onDoubleTap = showFavorites ? () => toggleFavorite(recipe.id) : undefined;

  // Switching from below the switch brings it back to the top, under the header.
  const scrollBack = (switchView: ComponentRef<typeof View>) => {
    if (!contentRef.current) return;
    switchView.measureLayout(contentRef.current, (_x, y) => {
      const top = y - headerHeight;

      if (scrolled.get() > top) scrollRef.current?.scrollTo({ y: top, animated: false });
    });
  };

  return (
    <TintContext value={tint}>
      {conversion ? <AutoConversion /> : null}
      {/* The page's lines and the steps' chips name the same foods, so one read covers them. */}
      {icons ? null : (
        <PrefetchIngredientIcons
          ids={recipe.recipeIngredients.map((line) => line.ingredientId)}
          recipeId={recipe.id}
        />
      )}
      {/* The header floats over the photo: its items stay pinned, with no bar or title behind
          them, and content scrolled under the status bar blurs softly. */}
      <ScreenHeader options={{ scrollEdgeEffects: { top: "soft" } }} right={headerItems} />
      <Animated.ScrollView
        ref={scrollRef}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        style={{ backgroundColor: pageColor }}
        testID="recipe-screen"
      >
        {/* One tree whichever way the Duo folds, so the page's state outlives a fold. Unfolded,
            the photo and the title block share a row, and Ingredients stays in view beside the tabs. */}
        <View
          ref={contentRef}
          collapsable={false}
          className="gap-4"
          style={unfolded ? { paddingTop: 20, paddingRight: sideBar } : undefined}
        >
          <View
            style={unfolded ? { flexDirection: "row", marginLeft: columns.left.left } : undefined}
          >
            <View style={unfolded ? { width: columns.left.width } : undefined}>
              <RecipeHero
                framed={unfolded ? columns.left : undefined}
                height={heroHeight}
                pageColor={pageColor}
                recipe={recipe}
                onDoubleTap={onDoubleTap}
              />
            </View>
            {/* Closed, the photo runs edge to edge and what is under it keeps clear of the side bar. */}
            <View
              className="gap-4"
              style={
                unfolded
                  ? { marginLeft: gutter, width: columns.right.width, justifyContent: "center" }
                  : { marginTop: -HERO_OVERLAP, paddingLeft: 20, paddingRight: 20 + sideBar }
              }
              onLayout={({ nativeEvent: { layout } }) => setTitleBlockHeight(layout.height)}
            >
              {heading}
              <RecipeHeader recipe={recipe} />
            </View>
          </View>
          <RecipeTabs
            apart={unfolded}
            arrange={(tabs, ingredients, ingredientsShown) => (
              // The row ends with the page's bottom padding, so the pinned pane can ride to its end.
              <View
                className={unfolded ? undefined : "gap-4"}
                style={
                  unfolded
                    ? {
                        flexDirection: "row-reverse",
                        justifyContent: "space-between",
                        paddingLeft: columns.left.left,
                        paddingBottom: bottomInset,
                      }
                    : { paddingLeft: 20, paddingRight: 20 + sideBar, paddingBottom: bottomInset }
                }
                testID="recipe-pinned-row"
                onLayout={({ nativeEvent: { layout } }) =>
                  pinnedRow.set({ top: layout.y, height: layout.height })
                }
              >
                {/* Closed, an empty tab column would add a second gap above Ingredients. */}
                <View
                  className={tabs || unfolded ? "gap-4" : "hidden"}
                  style={unfolded ? { width: columns.right.width } : undefined}
                >
                  {tabs}
                </View>
                <View
                  className={ingredientsShown ? undefined : "hidden"}
                  style={unfolded ? { width: columns.left.width } : undefined}
                >
                  <PinnedPane pinned={unfolded} row={pinnedRow} scrolled={scrolled}>
                    {ingredients}
                  </PinnedPane>
                </View>
              </View>
            )}
            shared={shared}
            onSwitch={scrollBack}
          />
        </View>
      </Animated.ScrollView>
    </TintContext>
  );
}

export function RecipeScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const text = useText();
  const back = useBackHeaderItem("recipe-back", () => router.back());
  const { recipe, state, retry } = useRecipeQuery(id);
  const sideBar = useSideBar();
  const page =
    state === "not-found" ? (
      <RecipeNotFound />
    ) : state === "offline" ? (
      <View className="bg-background flex-1 justify-center">
        <EmptyCard
          icon="cloud-offline-outline"
          placement="screen"
          testID="recipe-offline"
          title={text("recipes.detail.offline")}
        />
      </View>
    ) : state === "failed" ? (
      <View className="bg-background flex-1 justify-center">
        <EmptyCard
          action={{
            label: text("common.actions.retry"),
            icon: "refresh-outline",
            testID: "recipe-retry",
            onPress: retry,
          }}
          icon="alert-circle-outline"
          placement="screen"
          testID="recipe-failed"
          title={text("common.errorPage.title")}
        />
      </View>
    ) : recipe ? (
      <LoadedPageRecipe recipe={recipe}>
        <RecipePage key={recipe.id} />
      </LoadedPageRecipe>
    ) : (
      <RecipeSkeleton />
    );

  // Back in every state, a missing recipe too; the stack's anchor puts the list under a link.
  // Without a recipe the page's actions go, also those a recipe shown before it left.
  return (
    <>
      <ScreenHeader action left={[back]} right={state === "ready" ? undefined : []} />
      {state === "not-found" || state === "offline" || state === "failed" ? (
        <View className="bg-background flex-1" style={{ paddingRight: sideBar }}>
          {page}
        </View>
      ) : (
        page
      )}
    </>
  );
}
