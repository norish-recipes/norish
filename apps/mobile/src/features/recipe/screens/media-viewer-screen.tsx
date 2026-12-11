import type { ViewerParams, ViewerStep } from "@/lib/tab-routes";
import React, { useEffect } from "react";
import { View } from "react-native";
import { GlassCloseButton } from "@/components/glass";
import { useHideTabBar } from "@/lib/tab-bar-visibility";
import { viewerParamsOf } from "@/lib/tab-routes";
import { FullScreenWindow, useWindowInsets, useWindowLayout } from "@/lib/window-layout";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { FullRecipeDTO } from "@norish/shared/contracts";
import {
  resolveCookingModeSteps,
  sharedRecipeAsPage,
  useRecipeQuery,
} from "@norish/shared-react/recipes";

import { MediaViewer } from "../components/media-viewer";
import { useSharedLink } from "../hooks/use-shared-link";
import { heroItems, imageItems } from "../utils/hero-items";

function viewerItems(recipe: FullRecipeDTO, step: ViewerStep | undefined) {
  const system = recipe.systemUsed ?? "metric";

  if (step === undefined) return heroItems(recipe);

  const photos =
    "order" in step
      ? recipe.steps?.find((s) => s.order === step.order && s.systemUsed === system)?.images
      : resolveCookingModeSteps(recipe.steps ?? [], system).find(
          (s) => s.stepNumber === step.stepNumber
        )?.images;

  return imageItems(photos ?? []);
}

/** The viewer's route: the hero's items, or the photos of the step named by `step`, from `start`. */
export function MediaViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipe, isLoading } = useRecipeQuery(id);

  return (
    <FullScreenWindow>
      <RecipeMediaViewer isLoading={isLoading} recipe={recipe} />
    </FullScreenWindow>
  );
}

/** The viewer of a Share Link's recipe, read under its link. */
export function SharedMediaViewerScreen() {
  const { view, error, place, key } = useSharedLink();
  const recipe = view && view.kind !== "cookbook" ? sharedRecipeAsPage(view.recipe, key) : null;

  return (
    <FullScreenWindow>
      <RecipeMediaViewer isLoading={place === "here" && !view && !error} recipe={recipe} />
    </FullScreenWindow>
  );
}

/** With nothing to show, a gone recipe or a step without photos, it leaves: it has no back swipe. */
function RecipeMediaViewer({
  recipe,
  isLoading,
}: {
  recipe: FullRecipeDTO | null;
  isLoading: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const params = useLocalSearchParams<ViewerParams>();
  const { start, step } = viewerParamsOf(params);
  const { top } = useWindowInsets();
  const { sideBar, sideBarClose } = useWindowLayout();
  const items = recipe ? viewerItems(recipe, step) : [];
  const empty = !isLoading && items.length === 0;

  useHideTabBar();

  useEffect(() => {
    if (empty) router.back();
  }, [empty, router]);

  if (!recipe || items.length === 0) {
    return (
      <View className="flex-1 bg-black">
        <View className="absolute" style={sideBarClose ?? { top: top + 6, right: 20 + sideBar }}>
          <GlassCloseButton
            color="accent-foreground"
            testID="media-viewer-close"
            onPress={() => router.back()}
          />
        </View>
      </View>
    );
  }

  return (
    <MediaViewer
      items={items}
      label={
        step === undefined ? recipe.name : intl.formatMessage({ id: "recipes.detail.stepPhoto" })
      }
      start={Math.min(start, items.length - 1)}
      onClose={() => router.back()}
    />
  );
}
