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

/** Whether a tab `height` tall can lose the `least` height kept for it without the page moving, with
 * the page scrolled `past` where the switch sticks. A height not yet measured never can. */
export function canLoseReserve(height: number | undefined, least: number, past: number) {
  "worklet";

  return !!height && past <= height - least;
}

/** The page around a switch that sticks: it goes back to where the switch sticks, and the selected tab
 * keeps its `least` height until the page can rest there without. */
export function useStuckSwitch({
  selected,
  sliding,
  least,
  scrollRef,
  scrolled,
  stuckAt,
}: {
  selected: RecipeTabKey | undefined;
  /** Whether the tabs slide, which the kept height outlasts. */
  sliding: boolean;
  /** The least height of the selected tab that lets the page rest with the switch stuck. */
  least: number;
  scrollRef: TabPage["scrollRef"];
  scrolled: TabPage["scrolled"];
  /** How far the page is scrolled once the switch sticks. */
  stuckAt: SharedValue<number>;
}) {
  const heights = useSharedValue<Partial<Record<RecipeTabKey, number>>>({});
  const [reserved, setReserved] = useState(false);

  /** How far the page is scrolled past where the switch sticks. */
  const past = () => {
    "worklet";

    return Math.max(0, scrolled.get() - stuckAt.get());
  };
  /** Scrolls the page back to where the switch sticks; returns how far that was. */
  const scrollBack = () => {
    "worklet";
    const by = past();

    if (by > 0) scrollTo(scrollRef, 0, stuckAt.get(), false);

    return by;
  };

  useAnimatedReaction(
    () =>
      reserved &&
      !sliding &&
      canLoseReserve(selected && heights.get()[selected], least, scrolled.get() - stuckAt.get()),
    (free, was) => {
      if (free && !was) scheduleOnRN(setReserved, false);
    }
  );

  return {
    past,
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
