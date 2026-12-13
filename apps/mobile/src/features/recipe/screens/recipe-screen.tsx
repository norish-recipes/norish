import React from "react";
import { View } from "react-native";
import Animated, { useAnimatedRef, useScrollOffset, useSharedValue } from "react-native-reanimated";
import { EmptyCard } from "@/components/empty-card";
import { FoldColumns } from "@/components/fold-columns";
import { ScreenHeader } from "@/components/screen-header";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { useBackHeaderItem } from "@/lib/back-header-item";
import { useHomeIndicator } from "@/lib/home-indicator";
import { useText } from "@/lib/i18n/use-text";
import { recipeAction } from "@/lib/page-action";
import { tabListBottomInset } from "@/lib/tab-bar-placement";
import { useWindowLayout } from "@/lib/window-layout";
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
import { HERO_OVERLAP, RecipeHero } from "../components/recipe-hero";
import { RecipeNotFound } from "../components/recipe-not-found";
import { RecipeTabs } from "../components/recipe-tabs";
import { TintContext } from "../components/tint";
import { useHeroHeight } from "../hooks/use-hero-height";
import { useRecipeHeaderItems } from "../hooks/use-recipe-menu";
import { dishTint } from "../utils/dish-tint";
import { heroItems } from "../utils/hero-items";

/** The page before its recipe is read, with the title block of one that has a description and times. */
export function RecipeSkeleton() {
  const { barRoom, unfolded, pageMargin, pinnedPane } = useWindowLayout();
  const { heroHeight, titleBlock } = useHeroHeight(true);
  const title = (
    <View className="items-center gap-3.5 pt-1" {...titleBlock}>
      <Skeleton className="h-[38px] w-64 rounded-lg" />
      <View className="h-[46px] justify-evenly self-stretch">
        <Skeleton className="h-4 w-full rounded-lg" />
        <Skeleton className="h-4 w-48 self-center rounded-lg" />
      </View>
      <Skeleton className="mt-1 h-[52px] w-full rounded-full" />
      <View className="h-[37px] justify-between self-stretch px-1.5">
        <Skeleton className="h-2 w-full rounded-full" />
        <View className="flex-row justify-between">
          <Skeleton className="h-4 w-20 rounded-lg" />
          <Skeleton className="h-4 w-20 rounded-lg" />
        </View>
      </View>
    </View>
  );
  const tabs = <Skeleton className="h-11 w-full rounded-full" />;
  const card = <Skeleton className="h-60 w-full rounded-3xl" />;

  if (unfolded) {
    return (
      <View
        className="bg-background flex-1"
        style={{ paddingTop: pinnedPane.top }}
        testID="recipe-skeleton"
      >
        <FoldColumns
          at={-barRoom.left}
          className="gap-4"
          left={
            <>
              <Skeleton className="w-full rounded-3xl" style={{ height: heroHeight }} />
              {card}
            </>
          }
          right={
            <>
              {title}
              {tabs}
              {card}
            </>
          }
        />
      </View>
    );
  }

  return (
    <View className="bg-background flex-1" testID="recipe-skeleton">
      <Skeleton className="w-full rounded-none" style={{ height: heroHeight - HERO_OVERLAP }} />
      <View
        className="gap-4"
        style={{ paddingLeft: pageMargin + barRoom.left, paddingRight: pageMargin + barRoom.right }}
      >
        {title}
        {tabs}
        {card}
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
  const {
    barRoom,
    barSide,
    sideBar,
    unfolded,
    columns,
    foldGutter,
    pinnedPane,
    tabSwitch,
    pageMargin,
  } = useWindowLayout();
  const { left, right } = columns;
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
  const columnTop = useSharedValue(0);
  const pinnedRow = useSharedValue<PaneRow>({ top: 0, height: 0 });
  const { heroHeight, titleBlockHeight, titleBlock } = useHeroHeight(heroItems(recipe).length > 0);
  const bottomInset = tabListBottomInset(homeIndicator);
  // Closed, the photo runs edge to edge and what is under it keeps clear of the side bar.
  const closedSides = { left: pageMargin + barRoom.left, right: pageMargin + barRoom.right };
  const closedPadding = { paddingLeft: closedSides.left, paddingRight: closedSides.right };
  const pageColor = tint?.page ?? background;
  const onDoubleTap = showFavorites ? () => toggleFavorite(recipe.id) : undefined;

  // Closed, where the tabs start under the title block: the one sliding in beside them lies there.
  const tabsTop =
    heroHeight - HERO_OVERLAP + titleBlockHeight + tabSwitch.height + 2 * tabSwitch.gap;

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
        // Else a tap on a tab of the stuck switch also takes the page back to its photo.
        scrollsToTop={!tabSwitch.underTopTap}
        showsVerticalScrollIndicator={false}
        style={{ backgroundColor: pageColor }}
        testID="recipe-screen"
      >
        {/* One tree whichever way the Duo folds, so the page's state outlives a fold. Unfolded it is
            a row as tall as its taller column, and Ingredients step back under the photo. */}
        <View collapsable={false}>
          <RecipeTabs
            apart={unfolded}
            arrange={(tabs, ingredients, place) => (
              <View
                style={
                  unfolded
                    ? {
                        flexDirection: "row",
                        paddingTop: pinnedPane.top,
                        paddingLeft: barRoom.left + left.left,
                      }
                    : { paddingBottom: bottomInset }
                }
              >
                <View style={unfolded ? { width: left.width } : undefined}>
                  <RecipeHero
                    framed={unfolded ? left : undefined}
                    height={heroHeight}
                    pageColor={pageColor}
                    recipe={recipe}
                    onDoubleTap={onDoubleTap}
                  />
                </View>
                {/* Over the closed page's ingredients, for the switch that sticks there. */}
                <View
                  className="z-10 gap-4"
                  pointerEvents="box-none"
                  style={
                    unfolded
                      ? { marginLeft: foldGutter, width: right.width, paddingBottom: bottomInset }
                      : { marginTop: -HERO_OVERLAP, ...closedPadding }
                  }
                  onLayout={({ nativeEvent: { layout } }) => columnTop.set(layout.y)}
                >
                  <View className="gap-4" {...titleBlock}>
                    {heading}
                    <RecipeHeader recipe={recipe} />
                  </View>
                  {tabs}
                </View>
                {/* Unfolded it fills the row under the photo, so the pane can ride to the page's end. */}
                <View
                  className={place === "hidden" ? "hidden" : ""}
                  collapsable={false}
                  style={
                    unfolded
                      ? {
                          marginTop: heroHeight + 16,
                          marginLeft: -(left.width + foldGutter + right.width),
                          width: left.width,
                          paddingBottom: bottomInset,
                        }
                      : place === "beside"
                        ? { position: "absolute", top: tabsTop, ...closedSides }
                        : { marginTop: tabs ? 0 : tabSwitch.gap, ...closedPadding }
                  }
                  onLayout={({ nativeEvent: { layout } }) =>
                    pinnedRow.set({ top: layout.y, height: layout.height })
                  }
                >
                  {ingredients}
                </View>
                {/* The page's colour under the closed side bar, which a sliding tab goes behind. */}
                {sideBar > 0 && !unfolded ? (
                  <View
                    className="absolute bottom-0 z-20"
                    pointerEvents="none"
                    style={{
                      top: heroHeight,
                      width: sideBar,
                      backgroundColor: pageColor,
                      ...barSide.place(0),
                    }}
                  />
                ) : null}
              </View>
            )}
            frame={(card) => (
              <PinnedPane pinned={unfolded} row={pinnedRow} scrolled={scrolled}>
                {card}
              </PinnedPane>
            )}
            page={{
              scrollRef,
              scrolled,
              columnTop,
              header: headerHeight,
              end: bottomInset,
              color: pageColor,
            }}
            shared={shared}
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
  const { barSide, sideBar } = useWindowLayout();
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
      <ScreenHeader
        action={recipeAction(recipe)}
        left={[back]}
        right={state === "ready" ? undefined : []}
      />
      {state === "not-found" || state === "offline" || state === "failed" ? (
        <View className="bg-background flex-1" style={barSide.padding(sideBar)}>
          {page}
        </View>
      ) : (
        page
      )}
    </>
  );
}
