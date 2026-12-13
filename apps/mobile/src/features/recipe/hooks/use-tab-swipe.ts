import type Animated from "react-native-reanimated";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import { useEffect, useEffectEvent, useState } from "react";
import { I18nManager } from "react-native";
import { scrollTo, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { settleTo } from "@/lib/motion/settle-to";

import type { RecipeTabKey } from "@norish/shared-react/recipes";
import { SWIPE_SLOP, swipeDrawn, swipedTo, swipeNeighbour } from "@norish/shared-react/recipes";

import { useKeptTabHeight } from "./use-kept-tab-height";

/** A pan offset no finger reaches, for the side a drag may go without starting or failing the pan. */
export const OUT_OF_REACH = 10_000;

/** Where the panels are drawn. `at` is the tab at rest, or the one a swipe starts from or ends on. While
 * `beside`, `slide` moves them all but `kept`, `anchor` at 0; every tab but `at` lies `lift` lower. */
type Placed = {
  arrangement: string;
  at: RecipeTabKey | undefined;
  anchor: RecipeTabKey | undefined;
  lift: number;
  beside: boolean;
  /** The tab still drawn in its own place until the next render shows `at`. */
  kept?: RecipeTabKey;
};
type Places = {
  keys: readonly RecipeTabKey[];
  step: number;
  placed: SharedValue<Placed>;
  slide: SharedValue<number>;
};

/** How far `to` is drawn from `from`, the next tab being `step` further. */
function tabDistance(
  from: RecipeTabKey | undefined,
  to: RecipeTabKey | undefined,
  { keys, step }: Pick<Places, "keys" | "step">
) {
  "worklet";

  return (keys.indexOf(to!) - keys.indexOf(from!)) * step;
}

/** How far a tab's panel is drawn from its own place. One that isn't among the tabs stays there. */
export function panelOffset(key: RecipeTabKey, places: Places) {
  "worklet";
  const { at, anchor, lift, beside, kept } = places.placed.get();
  const slide = places.slide.get();

  if (!places.keys.includes(key)) return { x: 0, y: 0 };

  return {
    x: beside && key !== kept ? slide + tabDistance(anchor, key, places) : 0,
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
  onSelect,
  scrollRef,
  past,
  ...page
}: {
  keys: readonly RecipeTabKey[];
  selected: RecipeTabKey | undefined;
  width: number;
  travel: number;
  onSelect: (key: RecipeTabKey) => void;
  scrollRef: AnimatedRef<Animated.ScrollView>;
  /** How far the page is scrolled past where the switch sticks, below 0 short of it. */
  past: SharedValue<number>;
} & Omit<Parameters<typeof useKeptTabHeight>[0], "placed" | "neighbour">) {
  const reduceMotion = useReducedMotion();
  const rtl = I18nManager.isRTL;
  const step = rtl ? -travel : travel;
  // A swipe belongs to the tabs and the width it began in.
  const arrangement = `${keys.join()} ${step}`;
  const placed = useSharedValue<Placed>({
    arrangement,
    at: selected,
    anchor: selected,
    lift: 0,
    beside: false,
  });
  const slide = useSharedValue(0);
  const places = { keys, step, placed, slide };
  const held = useSharedValue(false);
  // Where the finger would have been at `slide` 0.
  const start = useSharedValue(0);
  /** The tab drawn beside the selected one while it slides, and what the UI thread last asked for. */
  const [neighbour, setNeighbour] = useState<RecipeTabKey | null>(null);
  const asked = useSharedValue<RecipeTabKey | null>(null);
  const { setKeptHeight, keepForSwitch, ...keeping } = useKeptTabHeight({
    selected,
    neighbour,
    placed,
    ...page,
  });

  /** Scrolls the page back to where the switch sticks; returns how far that was. It goes before
   * `keepForSwitch`: the scroll is told at once, and a tall tab still selected drops the kept height. */
  const scrollBack = () => {
    "worklet";
    const by = Math.max(0, past.get());

    if (by > 0) scrollTo(scrollRef, 0, page.stuckAt.get(), false);

    return by;
  };

  /** The one way a swipe ends, finished or overtaken: `key` rests in its own place. The tab it leaves
   * is drawn until the next render, so it moves up with a page scrolled back `by`. */
  const restOn = (key: RecipeTabKey | undefined, by = 0) => {
    "worklet";
    held.set(false);
    slide.set(0);
    const { at } = placed.get();
    const drawn = key === at || key === asked.get();

    // A neighbour that is still drawn waits beside the tab until it is hidden.
    placed.set({
      arrangement,
      at: key,
      anchor: key,
      lift: -by,
      beside: asked.get() !== null,
      kept: drawn ? undefined : at,
    });
    asked.set(null);
    scheduleOnRN(setNeighbour, null);
  };

  // The tabs, their width or the selected one changed some other way, as by a fold.
  const catchUp = useEffectEvent(() =>
    scheduleOnUI(() => {
      "worklet";
      const now = placed.get();

      if (now.at !== selected || now.arrangement !== arrangement) restOn(selected);
    })
  );

  useEffect(() => catchUp(), [arrangement, selected]);

  // Every other tab is hidden now, so none has to wait beside the selected one.
  const stack = useEffectEvent(() =>
    scheduleOnUI(() => {
      "worklet";
      if (!held.get() && slide.get() === 0) restOn(placed.get().at);
    })
  );

  useEffect(() => {
    if (neighbour === null) stack();
  }, [neighbour, selected]);

  /** `left` is the tab that slides away, none when nothing slides; `kept` is what `keepForSwitch` gave. */
  const arrive = (key: RecipeTabKey, left: RecipeTabKey | null, kept: number) => {
    setNeighbour(left);
    setKeptHeight(kept);
    onSelect(key);
  };
  /** Switches without sliding. */
  const switchTo = (key: RecipeTabKey) => {
    "worklet";
    const by = scrollBack();
    const kept = keepForSwitch();

    restOn(key, by);
    scheduleOnRN(arrive, key, null, kept);
  };

  /** Draws the content for a finger at `offset`, and the tab that uncovers beside it. */
  const follow = (offset: number) => {
    "worklet";
    const place = { keys, selected: placed.get().at, rtl };
    const key = swipeNeighbour(offset, place);

    slide.set(swipeDrawn(offset, place));
    if (!key || key === asked.get()) return;
    asked.set(key);
    scheduleOnRN(setNeighbour, key);
  };

  const first = keys[0] === selected;
  const sideways = {
    // On the first tab a swipe back leaves the page, which is iOS's own gesture.
    activeOffsetX: (first
      ? rtl
        ? [-OUT_OF_REACH, SWIPE_SLOP]
        : [-SWIPE_SLOP, OUT_OF_REACH]
      : [-SWIPE_SLOP, SWIPE_SLOP]) as [number, number],
    failOffsetX: (first
      ? rtl
        ? [-SWIPE_SLOP, OUT_OF_REACH]
        : [-OUT_OF_REACH, SWIPE_SLOP]
      : [-OUT_OF_REACH, OUT_OF_REACH]) as [number, number],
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
      const at = placed.get().at!;
      // Caught while it settles, the tab stays under the finger.
      const from = panelOffset(at, places).x;

      start.set(from === 0 ? 0 : from + Math.sign(from) * SWIPE_SLOP - event.translationX);
      placed.set({ arrangement, at, anchor: at, lift: Math.max(0, past.get()), beside: true });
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
      const left = placed.get().at!;
      const velocity = event.velocityX;
      const key = event.canceled
        ? undefined
        : swipedTo({
            keys,
            selected: left,
            rtl,
            offset: start.get() + event.translationX,
            velocity,
            width,
          });

      if (reduceMotion) {
        if (key) switchTo(key);

        return;
      }
      const end = key ?? left;

      if (key) {
        const by = scrollBack();
        const kept = keepForSwitch();

        placed.set({ ...placed.get(), at: key, lift: -by });
        asked.set(left);
        scheduleOnRN(arrive, key, left, kept);
      }
      slide.set(
        settleTo(tabDistance(end, left, places), { reduceMotion, velocity }, (finished) => {
          "worklet";
          if (finished) restOn(end);
        })
      );
    },
  };

  return {
    /** One panel's pan. Where the panel doesn't swipe it still takes the drag, which then presses nothing. */
    panWhen: (swipes: boolean) => (swipes && keys.length > 1 ? pan : sideways),
    neighbour,
    places,
    ...keeping,
    select: (key: RecipeTabKey) => {
      if (key !== selected) scheduleOnUI(switchTo, key);
    },
  };
}

export type TabSwipe = ReturnType<typeof useTabSwipe>;
