import React from "react";
import { ScrollView, View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { PageActionBarItem, useTimerBarItems } from "@/components/side-bar-items";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { useBackHeaderItem } from "@/lib/back-header-item";
import { useHomeIndicator } from "@/lib/home-indicator";
import { useText } from "@/lib/i18n/use-text";
import { tabListBottomInset } from "@/lib/tab-bar-placement";
import { useSideBar } from "@/lib/window-layout";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Skeleton, useThemeColor } from "heroui-native";

import {
  useArrangedSections,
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

import { PrefetchIngredientIcons } from "../components/ingredient-icon-prefetch";
import { RecipeHeader } from "../components/recipe-header";
import { HERO_HEIGHT, RecipeHero } from "../components/recipe-hero";
import { RecipeNotFound } from "../components/recipe-not-found";
import { RecipeSection } from "../components/recipe-sections";
import { TintContext } from "../components/tint";
import { useRecipeHeaderItems } from "../hooks/use-recipe-menu";
import { dishTint } from "../utils/dish-tint";

export function RecipeSkeleton() {
  const sideBar = useSideBar();

  return (
    <View className="bg-background flex-1" testID="recipe-skeleton">
      <Skeleton className="w-full rounded-none" style={{ height: HERO_HEIGHT - 48 }} />
      <View className="items-center gap-3 px-5 pt-4" style={{ marginRight: sideBar }}>
        <Skeleton className="h-[38px] w-64 rounded-lg" />
        <Skeleton className="h-[52px] w-full rounded-full" />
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
 * `heading`), sections in the reader's order, or the default for a link. */
export function RecipePage({
  heading,
  shared = false,
}: {
  heading?: React.ReactNode;
  shared?: boolean;
}) {
  const recipe = useLoadedPageRecipe();
  const homeIndicator = useHomeIndicator();
  const sideBar = useSideBar();
  const scheme = useResolvedColorScheme();
  const [colorMode] = useDevicePreference("recipePageColor");
  const { canUse } = useRights().of(recipe);
  const showFavorites = useHiddenItemVisibility().showFavorites && canUse;
  const { toggleFavorite } = useFavoritesMutation();
  const [background] = useThemeColor(["background"] as const);
  const headerItems = useRecipeHeaderItems();
  const timer = useTimerBarItems();
  const tint = colorMode === "dish" ? dishTint(recipe.dishColor, scheme) : null;
  const { conversion, icons } = usePageAbilities();
  const sections = useArrangedSections("phone", { shared });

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
      <Stack.Screen
        options={{
          // The header floats over the photo: its items stay pinned, with no bar or title behind
          // them, and content scrolled under the status bar blurs softly.
          scrollEdgeEffects: { top: "soft" },
          unstable_headerRightItems: () => [...headerItems, ...timer],
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        style={{ backgroundColor: tint?.page ?? background }}
        testID="recipe-screen"
      >
        <RecipeHero
          pageColor={tint?.page ?? background}
          recipe={recipe}
          onDoubleTap={showFavorites ? () => toggleFavorite(recipe.id) : undefined}
        />
        {/* The photo runs edge to edge; what is under it keeps clear of the side bar. */}
        <View
          className="-mt-12 gap-4"
          style={{ paddingBottom: tabListBottomInset(homeIndicator), paddingRight: sideBar }}
        >
          {heading}
          <RecipeHeader recipe={recipe} />
          <View className="gap-4 px-5">
            {sections.flat().map((name) => (
              <RecipeSection key={name} name={name} />
            ))}
          </View>
        </View>
      </ScrollView>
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
  const timer = useTimerBarItems();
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
      <PageActionBarItem />
      <Stack.Screen
        options={{
          ...(state === "ready" ? {} : { unstable_headerRightItems: () => timer }),
          unstable_headerLeftItems: () => [back],
        }}
      />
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
