import type { ComponentProps } from "react";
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
import { ScreenHeader } from "@/components/screen-header";
import { ServerImage } from "@/components/server-image";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { lightImpact } from "@/lib/haptics";
import { HingeProbe } from "@/lib/hinge-probe";
import { useText } from "@/lib/i18n/use-text";
import { sprung } from "@/lib/motion/spring";
import { useHideTabBar } from "@/lib/tab-bar-visibility";
import { cookStepOf } from "@/lib/tab-routes";
import { useCookLayout, useWindowLayout } from "@/lib/window-layout";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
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
import { GlassTimerList, TimerScrim } from "../components/timer-list";
import { TimerPill } from "../components/timer-pill";
import { TintContext } from "../components/tint";
import { dishTint } from "../utils/dish-tint";

// The column clears the header above, and the bar with its progress row below. A short window
// gives the step that room instead.
const TALL = {
  top: 140,
  bottom: BAR_BOTTOM + BAR_HEIGHT + 108,
};
const SHORT = {
  top: 76,
  bottom: BAR_BOTTOM + BAR_HEIGHT + 50,
};
// Unfolded the header sits over the ingredients, so the step's column starts near the top.
const UNFOLDED = { top: 20, bottom: SHORT.bottom };
/** The header's row: its photo, the tallest part. */
const HEADER_ROW = 46;
/** Unfolded, the ingredients scroll from under the header, fading in over this gap to their title. */
const UNFOLDED_FADE = 18;
/** Half open, the gap from the fold to the ingredients' title. */
const HALF_OPEN_GAP = 40;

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
 * timer calls `onTimers`, else opens the timer list. Elsewhere no header, set again as the window folds. */
function CookSideBar({ onTimers }: { onTimers?: () => void }) {
  const router = useRouter();
  const text = useText();
  const { barItems } = useWindowLayout();

  return (
    <ScreenHeader
      options={{
        headerShown: barItems,
        headerTransparent: true,
        headerShadowVisible: false,
        headerBackVisible: false,
        title: "",
      }}
      right={[
        {
          type: "button",
          label: text("common.actions.close"),
          accessibilityLabel: text("common.actions.close"),
          icon: { type: "sfSymbol", name: "xmark" },
          identifier: "cook-close",
          onPress: () => router.back(),
        },
      ]}
      onTimers={onTimers}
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
        <ServerImage
          className="bg-default rounded-[14px]"
          path={image}
          style={{ width: HEADER_ROW, height: HEADER_ROW }}
        />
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

/** The current step's ingredients apart from it, scrolling in under a fade over the `gap` above
 * their title. */
function SplitIngredients({
  gap,
  page,
  ...list
}: { gap: number; page: string } & Omit<ComponentProps<typeof CookIngredients>, "top">) {
  return (
    <>
      <CookIngredients {...list} top={gap} />
      <FadeEdge color={page} edge="top" height={gap} solidFraction={0} />
    </>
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
  // Unfolded, the header's measured bottom, which grows with Dynamic Type.
  const [headerEnd, setHeaderEnd] = useState<number | null>(null);
  const { timersEnabled } = useTimersEnabledQuery();
  const { top } = useSafeAreaInsets();
  const layout = useCookLayout();
  const { width, sideBar, shortWithSideBar, barItems, unfolded, columns, endBleed } = layout;
  const { halfOpen, cookSplit } = layout;
  // Half open the step takes the standing half, down to the fold.
  const room = unfolded
    ? UNFOLDED
    : halfOpen
      ? { top: TALL.top, bottom: halfOpen.below }
      : shortWithSideBar
        ? SHORT
        : TALL;
  // Unfolded or half open the step's ingredients show apart from it, so there is no Ingredients view.
  const shown = cookSplit ? "steps" : view;
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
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
    enabled: !cookSplit,
    runOnJS: true,
    onActivate,
  });
  const left = useFlingGesture(fling(Directions.LEFT, () => setView("ingredients")));
  const right = useFlingGesture(fling(Directions.RIGHT, () => setView("steps")));
  const swipe = useCompetingGestures(left, right);

  const header = <CookHeader onClose={barItems ? undefined : () => router.back()} />;

  return (
    <TintContext value={tint}>
      <CookSideBar onTimers={() => setTimersOpen(!timersOpen)} />
      <HingeProbe />
      <View className="flex-1" style={{ backgroundColor: page }} testID="cook-mode">
        <View className="flex-1" style={{ marginRight: sideBar }}>
          {unfolded ? (
            <>
              <View
                className="absolute bottom-0"
                // The rows pad their own sides, so they end at the left column's edge.
                style={{
                  top: headerEnd ?? headerTop(top) + HEADER_ROW,
                  left: 0,
                  width: layout.listPane.width + layout.rowColumns.margin,
                }}
              >
                <SplitIngredients
                  checked={checked}
                  gap={UNFOLDED_FADE}
                  page={page}
                  step={{ steps, current }}
                  onCheckedChange={setChecked}
                />
              </View>
              <View
                className="absolute top-0 left-0"
                style={{ width: layout.listPane.width }}
                onLayout={({ nativeEvent }) => setHeaderEnd(nativeEvent.layout.height)}
              >
                {header}
              </View>
            </>
          ) : null}
          {/* Unfolded, the step and its bar take the right column, its 20 pt sides reaching the side bar. */}
          <View
            className="absolute top-0 bottom-0"
            style={{ left: unfolded ? columns.right.left - BAR_SIDE : 0, right: -endBleed }}
          >
            <GestureDetector gesture={swipe}>
              <View className="flex-1" style={{ paddingTop: room.top, paddingBottom: room.bottom }}>
                {shown === "ingredients" ? (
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
            {/* The fades end where the step column starts, so a step drawn whole is never washed out.
                Half open the flat half is solid from the fold, so no step shows past it. */}
            <FadeEdge color={page} edge="top" height={room.top} solidFraction={0.85} />
            <FadeEdge
              color={page}
              edge="bottom"
              height={room.bottom}
              solidFraction={halfOpen ? 1 : 0.68}
            />
            {/* Half open, the step's ingredients lie on the flat half, from the fold to the bar. */}
            {halfOpen ? (
              <View
                className="absolute right-0 left-0"
                style={{ top: halfOpen.fold, bottom: SHORT.bottom }}
              >
                <SplitIngredients
                  columns
                  checked={checked}
                  gap={HALF_OPEN_GAP}
                  page={page}
                  step={{ steps, current }}
                  onCheckedChange={setChecked}
                />
              </View>
            ) : null}
            {unfolded ? null : <View className="absolute top-0 right-0 left-0">{header}</View>}
            {timersOpen && !barItems ? <TimerScrim onClose={() => setTimersOpen(false)} /> : null}
            <CookBar
              current={current}
              nextHidden={timersOpen}
              pillWidth={pillWidth}
              readyAt={readyAt}
              total={steps.length}
              view={shown}
              onDone={() => router.back()}
              onStepChange={goTo}
              onViewChange={setView}
            />
          </View>
          {timersEnabled && !barItems ? (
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
        {/* Out past the side bar's margin, so its scrim dims the whole screen. */}
        {timersOpen && barItems ? (
          <GlassTimerList
            bottom={BAR_BOTTOM}
            left={BAR_SIDE}
            width={width - sideBar - 2 * BAR_SIDE + endBleed}
            onClose={() => setTimersOpen(false)}
          />
        ) : null}
      </View>
    </TintContext>
  );
}

/** The recipe's route in the Recipes stack, seen from a screen of cook mode's own stack. */
const useRecipeRoute = () => useNavigation().getParent()?.getParent();

/** Turns off the Recipes stack's full-screen back swipe while open: it would pop the recipe route
 * under deep-linked cook mode before the screen's own fling. */
function useNoHostBackSwipe() {
  const host = useRecipeRoute();

  useEffect(() => {
    host?.setOptions({ gestureEnabled: false });

    return () => host?.setOptions({ gestureEnabled: true });
  }, [host]);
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
