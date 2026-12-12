import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import { useState } from "react";
import { scrollTo, useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { RecipeTabKey } from "@norish/shared-react/recipes";

/** The page the tabs sit in: its scroll view, what it keeps clear at its top (`header`) and its `end`,
 * its colour, and where the switch's column starts in it. */
export type TabPage = {
  scrollRef: AnimatedRef<Animated.ScrollView>;
  scrolled: SharedValue<number>;
  columnTop: SharedValue<number>;
  header: number;
  end: number;
  color: string;
};

/** How far short of sticking a switch still counts as stuck: iOS rounds where the page stops. */
const ROUNDING = 1;

/** Whether a tab `height` tall can lose the `least` height kept for it without the page moving: it is
 * scrolled no further than where the tab lets it end, or to its top. An unmeasured height never can. */
export function canLoseReserve({
  height,
  least,
  past,
  stuckAt,
}: {
  height: number | undefined;
} & Record<"least" | "past" | "stuckAt", number>) {
  "worklet";

  return !!height && past <= Math.max(height - least, -stuckAt);
}

/** The page around a switch that sticks: it goes back to where the switch sticks, and the selected tab
 * keeps its `least` height until the page can rest there without. */
export function useStuckSwitch({
  selected,
  sliding,
  least,
  scrollRef,
  past,
  stuckAt,
}: {
  selected: RecipeTabKey | undefined;
  /** Whether the tabs slide, which the kept height outlasts. */
  sliding: boolean;
  /** The least height of the selected tab that lets the page rest with the switch stuck. */
  least: number;
  scrollRef: TabPage["scrollRef"];
  /** How far the page is scrolled past where the switch sticks, below 0 short of it. */
  past: SharedValue<number>;
  /** How far the page is scrolled once the switch sticks. */
  stuckAt: SharedValue<number>;
}) {
  const heights = useSharedValue<Partial<Record<RecipeTabKey, number>>>({});
  const [reserved, setReserved] = useState(false);

  /** Scrolls the page back to where the switch sticks; returns how far that was. */
  const scrollBack = () => {
    "worklet";
    const by = Math.max(0, past.get());

    if (by > 0) scrollTo(scrollRef, 0, stuckAt.get(), false);

    return by;
  };

  useAnimatedReaction(
    () =>
      reserved &&
      !sliding &&
      canLoseReserve({
        height: selected && heights.get()[selected],
        least,
        past: past.get(),
        stuckAt: stuckAt.get(),
      }),
    (free, was) => {
      if (free && !was) scheduleOnRN(setReserved, false);
    }
  );

  return {
    /** Whether the switch sticks. */
    isStuck: () => {
      "worklet";

      return past.get() > -ROUNDING;
    },
    scrollBack,
    /** Keeps the selected tab's `least` height from the next render on. */
    reserve: () => setReserved(true),
    reserved: reserved ? least : undefined,
    setHeight: (key: RecipeTabKey, height: number) =>
      heights.modify((all) => {
        "worklet";

        return { ...all, [key]: height };
      }),
  };
}
