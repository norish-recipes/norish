import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  Directions,
  GestureDetector,
  useCompetingGestures,
  useFlingGesture,
} from "react-native-gesture-handler";
import Animated, {
  FadeInLeft,
  FadeInRight,
  FadeOutLeft,
  FadeOutRight,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FadeEdge } from "@/components/fade-edge";
import { GlassCloseButton } from "@/components/glass";
import { ServerImage } from "@/components/server-image";
import { useTimerBarItems } from "@/components/side-bar-items";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { lightImpact } from "@/lib/haptics";
import { useText } from "@/lib/i18n/use-text";
import { sprung } from "@/lib/motion/spring";
import { useHideTabBar } from "@/lib/tab-bar-visibility";
import { cookStepOf } from "@/lib/tab-routes";
import { useWindowLayout } from "@/lib/window-layout";
import { Stack, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";

import { useTimersEnabledQuery } from "@norish/shared-react/config";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { useDevicePreference } from "@norish/shared-react/reader";
import {
  clampStep,
  LoadedPageRecipe,
  resolveCookingModeSteps,
  useLoadedPageRecipe,
  useRecipePageStore,
  useRecipeQuery,
} from "@norish/shared-react/recipes";
import { formatMinutesHM } from "@norish/shared/lib/helpers";
import { primaryRecipeImage } from "@norish/shared/lib/recipe-media";

import type { CookView } from "../components/cook-bar";
import { BAR_BOTTOM, BAR_HEIGHT, BAR_SIDE, COOK_PILL, CookBar } from "../components/cook-bar";
import { CookIngredients } from "../components/cook-ingredients";
import { CookSteps, CROSSFADE_IN, CROSSFADE_OUT } from "../components/cook-steps";
import { RecipeNotFound } from "../components/recipe-not-found";
import { TimerScrim } from "../components/timer-list";
import { TimerPill } from "../components/timer-pill";
import { TintContext } from "../components/tint";
import { dishTint } from "../utils/dish-tint";

// The column clears the header above, and the bar with its progress row below. A short window
// gives the step that room instead, so its fades stay clear of the text.
const TALL = {
  top: 140,
  bottom: BAR_BOTTOM + BAR_HEIGHT + 108,
  fadeTop: { height: 170, solidFraction: 0.7 },
  fadeBottom: { height: 250, solidFraction: 0.52 },
};
const SHORT = {
  top: 76,
  bottom: BAR_BOTTOM + BAR_HEIGHT + 50,
  fadeTop: { height: 110, solidFraction: 0.7 },
  fadeBottom: { height: 170, solidFraction: 0.75 },
};

/** The Steps ↔ Ingredients switch: a view slides in from `side` on the pager's spring. */
function viewSwitch(side: "left" | "right", reduceMotion: boolean) {
  if (reduceMotion) return { entering: CROSSFADE_IN, exiting: CROSSFADE_OUT };
  if (side === "left") {
    return { entering: sprung(FadeInLeft.springify()), exiting: sprung(FadeOutLeft.springify()) };
  }

  return { entering: sprung(FadeInRight.springify()), exiting: sprung(FadeOutRight.springify()) };
}

/** Where the header and the loading close button start; the floor is for the Duo's 0 pt top inset. */
const headerTop = (inset: number) => Math.max(inset + 6, 20);

/** On a side-bar window, Close and the timer as header items, which iOS puts in the side bar; the
 * timer opens `onTimers`, else the timer list. Elsewhere no header, set again as the window folds. */
function CookSideBar({ onTimers }: { onTimers?: () => void }) {
  const router = useRouter();
  const text = useText();
  const { barItems } = useWindowLayout();
  const timer = useTimerBarItems(onTimers);

  return (
    <Stack.Screen
      options={{
        headerShown: barItems,
        headerTransparent: true,
        headerShadowVisible: false,
        headerBackVisible: false,
        title: "",
        unstable_headerRightItems: () => [
          {
            type: "button",
            label: text("common.actions.close"),
            icon: { type: "sfSymbol", name: "xmark" },
            identifier: "cook-close",
            onPress: () => router.back(),
          },
          ...timer,
        ],
      }}
    />
  );
}

function CookHeader({ onClose }: { onClose?: () => void }) {
  const categoryLabel = useCategoryLabel();
  const recipe = useLoadedPageRecipe();
  const { top } = useSafeAreaInsets();
  const image = primaryRecipeImage(recipe);
  const subtitle = [
    recipe.categories.map(categoryLabel).join(", "),
    recipe.totalMinutes ? formatMinutesHM(recipe.totalMinutes) : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View className="flex-row items-center gap-3 pr-4 pl-5" style={{ paddingTop: headerTop(top) }}>
      {image ? (
        <ServerImage className="bg-default size-[46px] rounded-[14px]" path={image} />
      ) : null}
      <View className="min-w-0 flex-1 gap-px">
        <Text className="text-foreground text-[17px] font-semibold" numberOfLines={1}>
          {recipe.name}
        </Text>
        {subtitle ? (
          <Text className="text-muted text-sm" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {onClose ? <GlassCloseButton testID="cook-close" onPress={onClose} /> : null}
    </View>
  );
}

/** Turns `wakeLock` on while open, which ScreenKeepAwake makes the native hold; hands back only its own. */
function useCookKeepAwake() {
  const wakeLock = useRecipePageStore((state) => state.wakeLock);
  const setWakeLock = useRecipePageStore((state) => state.setWakeLock);
  const [took] = useState(() => wakeLock === "off");

  useEffect(() => {
    if (!took) return;
    setWakeLock("held");

    return () => setWakeLock("off");
  }, [took, setWakeLock]);
}

/** One Cooking Session over the recipe, Ready At fixed when it opened; a notification opens it on `step`. */
function CookMode() {
  const router = useRouter();
  const params = useLocalSearchParams<{ step?: string }>();
  const recipe = useLoadedPageRecipe();
  const scheme = useResolvedColorScheme();
  const [colorMode] = useDevicePreference("recipePageColor");
  const [background] = useThemeColor(["background"] as const);
  const steps = resolveCookingModeSteps(recipe.steps ?? [], recipe.systemUsed ?? "metric");
  const [step, setStep] = useState(() => clampStep(cookStepOf(params.step), steps.length));
  const [view, setView] = useState<CookView>("steps");
  const [timersOpen, setTimersOpen] = useState(false);
  const [pillWidth, setPillWidth] = useState(0);
  const { timersEnabled } = useTimersEnabledQuery();
  const { width, sideBar, shortWithSideBar, barItems } = useWindowLayout();
  const room = shortWithSideBar ? SHORT : TALL;
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const [readyAt] = useState(() =>
    recipe.totalMinutes && recipe.totalMinutes > 0
      ? Date.now() + recipe.totalMinutes * 60_000
      : null
  );
  const tint = colorMode === "dish" ? dishTint(recipe.dishColor, scheme) : null;
  const page = tint?.page ?? background;
  const current = clampStep(step, steps.length);
  // A light haptic once a step change is decided: a button, a peek tap, a fling or a release.
  const goTo = (next: number) => {
    const target = clampStep(next, steps.length);

    if (target !== current) lightImpact();
    setStep(target);
  };

  useCookKeepAwake();
  useIngredientIcons(
    recipe.recipeIngredients.map((line) => line.ingredientId),
    recipe.id
  );

  // A new notification tap while cook mode is open moves it to that timer's step.
  useEffect(() => {
    if (params.step !== undefined) setStep(cookStepOf(params.step));
  }, [params.step]);

  const reduceMotion = useReducedMotion();
  // The step column's own pan pages the steps, under Reduce Motion too.
  const fling = (direction: Directions, onActivate: () => void) => ({
    direction,
    runOnJS: true,
    onActivate,
  });
  const left = useFlingGesture(fling(Directions.LEFT, () => setView("ingredients")));
  const right = useFlingGesture(fling(Directions.RIGHT, () => setView("steps")));
  const swipe = useCompetingGestures(left, right);

  return (
    <TintContext value={tint}>
      {/* Ticket 06 points the timer at cook mode's own list; until then it opens the timer pill. */}
      <CookSideBar onTimers={() => setTimersOpen(true)} />
      <View className="flex-1" style={{ backgroundColor: page }} testID="cook-mode">
        <View className="flex-1" style={{ marginRight: sideBar }}>
          <GestureDetector gesture={swipe}>
            <View className="flex-1" style={{ paddingTop: room.top, paddingBottom: room.bottom }}>
              {view === "ingredients" ? (
                <Animated.View
                  className="absolute inset-0"
                  style={{ top: room.top - 10 }}
                  {...viewSwitch("right", reduceMotion)}
                >
                  <CookIngredients checked={checked} onCheckedChange={setChecked} />
                </Animated.View>
              ) : (
                <Animated.View className="flex-1" {...viewSwitch("left", reduceMotion)}>
                  <CookSteps current={current} steps={steps} onStepChange={goTo} />
                </Animated.View>
              )}
            </View>
          </GestureDetector>
          <FadeEdge color={page} edge="top" {...room.fadeTop} />
          <FadeEdge color={page} edge="bottom" {...room.fadeBottom} />
          <View className="absolute top-0 right-0 left-0">
            <CookHeader onClose={barItems ? undefined : () => router.back()} />
          </View>
          {timersOpen ? <TimerScrim onClose={() => setTimersOpen(false)} /> : null}
          <CookBar
            current={current}
            nextHidden={timersOpen}
            pillWidth={pillWidth}
            readyAt={readyAt}
            total={steps.length}
            view={view}
            onDone={() => router.back()}
            onStepChange={goTo}
            onViewChange={setView}
          />
          {timersEnabled ? (
            <TimerPill
              {...COOK_PILL}
              listLeft={BAR_SIDE}
              listWidth={width - sideBar - BAR_SIDE * 2}
              open={timersOpen}
              testID="cook-timers"
              onOpenChange={setTimersOpen}
              onWidthChange={setPillWidth}
            />
          ) : null}
        </View>
      </View>
    </TintContext>
  );
}

/** Turns off the Recipes stack's full-screen back swipe while open: it would pop the recipe route
 * under deep-linked cook mode before the screen's own fling. */
function useNoHostBackSwipe() {
  const navigation = useNavigation();

  useEffect(() => {
    // Cook mode's own stack, then the recipe's route in the Recipes stack.
    const host = navigation.getParent()?.getParent();

    host?.setOptions({ gestureEnabled: false });

    return () => host?.setOptions({ gestureEnabled: true });
  }, [navigation]);
}

/** Cook mode once its recipe loads; until then, or when it is gone, a close so a notification tap never strands. */
export function CookModeScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipe, state } = useRecipeQuery(id);
  const { top } = useSafeAreaInsets();
  const { sideBar, barItems } = useWindowLayout();

  useNoHostBackSwipe();
  useHideTabBar();

  if (recipe) {
    return (
      <LoadedPageRecipe recipe={recipe}>
        <CookMode />
      </LoadedPageRecipe>
    );
  }

  return (
    <View className="bg-background flex-1" testID="cook-mode-loading">
      {state === "not-found" ? (
        <View className="flex-1" style={{ paddingRight: sideBar }}>
          <RecipeNotFound />
        </View>
      ) : null}
      <CookSideBar />
      {barItems ? null : (
        <View className="absolute" style={{ top: headerTop(top), right: 16 + sideBar }}>
          <GlassCloseButton testID="cook-close" onPress={() => router.back()} />
        </View>
      )}
    </View>
  );
}
