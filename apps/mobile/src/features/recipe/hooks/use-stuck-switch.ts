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

/** Where the page has to be able to rest, as `past`, so that showing a tab `height` tall doesn't move it:
 * where it is, or where the switch sticks. Undefined at the page's top and when the tab is tall enough. */
export function restToKeep({
  height = 0,
  least,
  past,
  stuckAt,
}: {
  height: number | undefined;
} & Record<"least" | "past" | "stuckAt", number>) {
  "worklet";
  const rest = Math.min(past, 0);

  return past > -stuckAt && height < least + rest ? rest : undefined;
}

/** The rest to keep for a tab, with the page where it is now. The shared values come in as an object:
 * a reaction follows those in its own closure, not those a worklet it calls holds. */
function restFor(
  key: RecipeTabKey,
  {
    heights,
    least,
    past,
    stuckAt,
  }: {
    heights: SharedValue<Partial<Record<RecipeTabKey, number>>>;
    least: number;
    past: SharedValue<number>;
    stuckAt: SharedValue<number>;
  }
) {
  "worklet";

  return restToKeep({
    height: heights.get()[key],
    least,
    past: past.get(),
    stuckAt: stuckAt.get(),
  });
}

/** The page around a switch that sticks: it goes back to where the switch sticks, and a tab too short
 * for where the page rests keeps the height that takes until the page is scrolled back up. */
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
  const resting = { heights, least, past, stuckAt };
  const [kept, setKept] = useState<number>();

  /** Scrolls the page back to where the switch sticks; returns how far that was. */
  const scrollBack = () => {
    "worklet";
    const by = Math.max(0, past.get());

    if (by > 0) scrollTo(scrollRef, 0, stuckAt.get(), false);

    return by;
  };

  useAnimatedReaction(
    () => kept !== undefined && !sliding && (!selected || restFor(selected, resting) === undefined),
    (free, was) => {
      if (free && !was) scheduleOnRN(setKept, undefined);
    }
  );

  return {
    scrollBack,
    restFor: (key: RecipeTabKey) => {
      "worklet";

      return restFor(key, resting);
    },
    /** Keeps the selected tab tall enough for this rest from the next render on. */
    keepRest: setKept,
    keptHeight: kept === undefined ? undefined : least + kept,
    setHeight: (key: RecipeTabKey, height: number) =>
      heights.modify((all) => {
        "worklet";

        return { ...all, [key]: height };
      }),
  };
}
