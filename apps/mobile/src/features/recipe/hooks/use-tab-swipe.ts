import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import { useEffect, useRef, useState } from "react";
import { I18nManager } from "react-native";
import { usePanGesture } from "react-native-gesture-handler";
import {
  cancelAnimation,
  scrollTo,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { settleTo } from "@/lib/motion/settle-to";

import type { RecipeTabKey } from "@norish/shared-react/recipes";
import { SWIPE_SLOP, swipeDrawn, swipedTo, swipeNeighbour } from "@norish/shared-react/recipes";

/** A pan offset no finger reaches. */
const NEVER = 10_000;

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

/** Where a tab's panel is drawn, off its own place: `x` of `slide` with `anchor` at 0 and the next tab
 * `step` further; every tab but the one `at` rest is moved down by `lift`. */
export function panelOffset(
  key: RecipeTabKey,
  {
    keys,
    at,
    anchor,
    slide,
    lift,
    step,
    beside,
  }: {
    keys: readonly RecipeTabKey[];
    at: RecipeTabKey | undefined;
    anchor: RecipeTabKey | undefined;
    slide: number;
    lift: number;
    step: number;
    beside: boolean;
  }
) {
  "worklet";
  if (!keys.includes(key)) return { x: 0, y: 0 };

  return {
    x: beside ? slide + (keys.indexOf(key) - keys.indexOf(anchor!)) * step : 0,
    y: key === at ? 0 : lift,
  };
}

/** Swiping between neighbouring tabs. Every panel's place comes from shared values, so a render that
 * shows, hides or selects one never moves it; under Reduce Motion nothing slides. */
export function useTabSwipe({
  keys,
  selected,
  width,
  travel,
  least,
  scrollRef,
  scrolled,
  stuckAt,
  onSelect,
}: {
  keys: readonly RecipeTabKey[];
  selected: RecipeTabKey | undefined;
  width: number;
  travel: number;
  /** The least height of the selected tab that lets the page rest with the switch stuck. */
  least: number;
  scrollRef: TabPage["scrollRef"];
  scrolled: SharedValue<number>;
  /** How far the page is scrolled once the switch sticks. */
  stuckAt: SharedValue<number>;
  onSelect: (key: RecipeTabKey) => void;
}) {
  const reduceMotion = useReducedMotion();
  const rtl = I18nManager.isRTL;
  const step = rtl ? -travel : travel;
  const at = useSharedValue(selected);
  const anchor = useSharedValue(selected);
  const slide = useSharedValue(0);
  const goal = useSharedValue(0);
  const lift = useSharedValue(0);
  const beside = useSharedValue(false);
  const held = useSharedValue(false);
  // Where the finger would have been at `slide` 0.
  const start = useSharedValue(0);
  const heights = useSharedValue<Partial<Record<RecipeTabKey, number>>>({});
  // The tab last drawn beside the selected one, so it is asked for once.
  const peeked = useSharedValue<RecipeTabKey | undefined>(undefined);
  const [neighbour, setNeighbour] = useState<RecipeTabKey | null>(null);
  // Whether the tab keeps its `least` height.
  const [reserved, setReserved] = useState(false);
  // The last tab this hook asked for, which tells its own switches from any other's.
  const askedRef = useRef(selected);
  const swiping = neighbour !== null;

  const peek = (key: RecipeTabKey) => {
    setNeighbour(key);
    setReserved(true);
  };
  const rest = () => setNeighbour(null);
  /** `left` is the tab that slides away, none when nothing slides. */
  const arrive = (key: RecipeTabKey, left: RecipeTabKey | null) => {
    askedRef.current = key;
    setNeighbour(left);
    setReserved(true);
    onSelect(key);
  };

  /** Makes `key` the tab at rest: from below the switch the page goes back to where it sticks, and the
   * tab that leaves moves up as far, in the same frame. */
  const turnTo = (key: RecipeTabKey) => {
    "worklet";
    const past = Math.max(0, scrolled.get() - stuckAt.get());

    if (past > 0) scrollTo(scrollRef, 0, stuckAt.get(), false);
    lift.set(-past);
    at.set(key);
  };
  /** Switches without sliding. */
  const turnStill = (key: RecipeTabKey) => {
    "worklet";
    held.set(false);
    cancelAnimation(slide);
    if (beside.get()) {
      goal.set((keys.indexOf(anchor.get()!) - keys.indexOf(key)) * step);
      slide.set(goal.get());
    }
    turnTo(key);
    scheduleOnRN(arrive, key, null);
  };

  // With its neighbour hidden the tab rests in its own place.
  useEffect(() => {
    if (swiping) return;
    scheduleOnUI(() => {
      "worklet";
      if (held.get() || slide.get() !== goal.get()) return;
      anchor.set(at.get());
      peeked.set(undefined);
      beside.set(false);
      slide.set(0);
      goal.set(0);
    });
  }, [swiping, at, anchor, peeked, beside, slide, goal, held]);

  // A tab selected some other way, as by a fold, ends the swipe.
  useEffect(() => {
    if (askedRef.current === selected) return;
    askedRef.current = selected;
    scheduleOnUI(() => {
      "worklet";
      held.set(false);
      cancelAnimation(slide);
      at.set(selected);
      anchor.set(selected);
      slide.set(0);
      goal.set(0);
      scheduleOnRN(setNeighbour, null);
    });
  }, [selected, at, anchor, slide, goal, held]);

  // The reserve goes once the page can lose it without moving.
  useAnimatedReaction(
    () => {
      const height = selected && heights.get()[selected];

      return reserved && !swiping && !!height && scrolled.get() - stuckAt.get() <= height - least;
    },
    (free, was) => {
      if (free && !was) scheduleOnRN(setReserved, false);
    }
  );

  /** Draws the content for a finger at `offset`, and the tab that uncovers beside it. */
  const follow = (offset: number) => {
    "worklet";
    const place = { keys, selected: at.get(), rtl };
    const key = swipeNeighbour(offset, place);

    slide.set(swipeDrawn(offset, place));
    if (!key || key === peeked.get()) return;
    peeked.set(key);
    scheduleOnRN(peek, key);
  };

  const first = keys[0] === selected;
  const sideways = {
    // On the first tab a swipe back leaves the page, which is iOS's own gesture.
    activeOffsetX: (first
      ? rtl
        ? [-NEVER, SWIPE_SLOP]
        : [-SWIPE_SLOP, NEVER]
      : [-SWIPE_SLOP, SWIPE_SLOP]) as [number, number],
    failOffsetX: (first
      ? rtl
        ? [-SWIPE_SLOP, NEVER]
        : [-NEVER, SWIPE_SLOP]
      : [-NEVER, NEVER]) as [number, number],
    failOffsetY: [-SWIPE_SLOP, SWIPE_SLOP] as [number, number],
    maxPointers: 1,
  };
  const pan = {
    ...sideways,
    onActivate: (event: { translationX: number }) => {
      "worklet";
      held.set(true);
      if (reduceMotion) {
        start.set(0);

        return;
      }
      cancelAnimation(slide);
      // Caught while it settles, the tab stays under the finger.
      const from = panelOffset(at.get()!, {
        keys,
        at: at.get(),
        anchor: anchor.get(),
        slide: slide.get(),
        lift: 0,
        step,
        beside: beside.get(),
      }).x;

      start.set(from === 0 ? 0 : from + Math.sign(from) * SWIPE_SLOP - event.translationX);
      anchor.set(at.get());
      lift.set(Math.max(0, scrolled.get() - stuckAt.get()));
      beside.set(true);
      peeked.set(undefined);
      follow(start.get() + event.translationX);
    },
    onUpdate: (event: { translationX: number }) => {
      "worklet";
      if (!held.get() || reduceMotion) return;
      follow(start.get() + event.translationX);
    },
    onDeactivate: (event: { translationX: number; velocityX: number; canceled: boolean }) => {
      "worklet";
      if (!held.get()) return;
      held.set(false);
      const velocity = event.velocityX;
      const key = event.canceled
        ? undefined
        : swipedTo({
            keys,
            selected: at.get(),
            rtl,
            offset: start.get() + event.translationX,
            velocity,
            width,
          });

      if (reduceMotion) {
        if (key) turnStill(key);

        return;
      }
      goal.set(key ? (keys.indexOf(at.get()!) - keys.indexOf(key)) * step : 0);
      if (key) {
        const left = at.get()!;

        turnTo(key);
        peeked.set(left);
        scheduleOnRN(arrive, key, left);
      }
      slide.set(
        settleTo(goal.get(), { reduceMotion, velocity }, (finished) => {
          "worklet";
          if (finished) scheduleOnRN(rest);
        })
      );
    },
  };

  return {
    /** One panel's pan. Where the panel doesn't swipe it still takes the drag, which then presses nothing. */
    panWhen: (swipes: boolean) => (swipes && keys.length > 1 ? pan : sideways),
    /** The tab drawn beside the selected one while it slides. */
    neighbour,
    least: reserved ? least : undefined,
    places: { keys, at, anchor, slide, lift, step, beside },
    setHeight: (key: RecipeTabKey, height: number) =>
      heights.modify((all) => {
        "worklet";

        return { ...all, [key]: height };
      }),
    select: (key: RecipeTabKey) => {
      if (key !== selected) scheduleOnUI(turnStill, key);
    },
  };
}

export type TabSwipe = ReturnType<typeof useTabSwipe>;
