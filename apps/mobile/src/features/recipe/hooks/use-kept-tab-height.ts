import type { SharedValue } from "react-native-reanimated";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

import type { RecipeTabKey } from "@norish/shared-react/recipes";
import { keptTabHeight } from "@norish/shared-react/recipes";

type Content = { getBoundingClientRect: () => { height: number } };
type Limits = {
  placed: Pick<SharedValue<{ at: RecipeTabKey | undefined }>, "get">;
  kept: Pick<SharedValue<number>, "get">;
  left: Pick<SharedValue<{ key: RecipeTabKey; limit: number } | null>, "get">;
  room: number;
};

/** How much of a tab's rendered height still counts: the lowered one at rest and until a render hides
 * it, else all of it, so the next tab has its height in the very frame that first draws it. */
export function keptLimit(key: RecipeTabKey, { placed, kept, left, room }: Limits) {
  "worklet";
  if (key === placed.get().at) return kept.get();
  const leaving = left.get();

  return key === leaving?.key ? leaving.limit : Math.ceil(room);
}

/** The height the tabs are kept at by `keptTabHeight`. A switch's render draws it, together with the
 * tab that needs it; from there the UI thread lowers it through `keptLimit`. */
export function useKeptTabHeight({
  selected,
  neighbour,
  placed,
  room,
  scrolled,
  switchAt,
}: {
  /** The tab the last render shows, and the one it draws beside it. */
  selected: RecipeTabKey | undefined;
  neighbour: RecipeTabKey | null;
  /** `at` is the tab switched to, which a render shows a little later. */
  placed: Limits["placed"];
  /** The height that fills the window under the switch at that place. */
  room: number;
  scrolled: SharedValue<number>;
  /** How far the page is scrolled with the switch at its place under the top. */
  switchAt: SharedValue<number>;
}) {
  const contentsRef = useRef<Partial<Record<RecipeTabKey, Content | null>>>({});
  /** The drawn tabs' own heights. A hidden tab has none, as it can change before it is drawn again. */
  const heights = useSharedValue<Partial<Record<RecipeTabKey, number>>>({});
  const kept = useSharedValue(0);
  /** The tab a switch leaves, which the last render still shows, and how low it was then. */
  const left = useSharedValue<{ key: RecipeTabKey; limit: number } | null>(null);
  const [keptHeight, setKeptHeight] = useState(0);

  // `onLayout` leaves out a tab that comes back at the height it had, so every render measures.
  useLayoutEffect(() => {
    const drawn: Partial<Record<RecipeTabKey, number>> = {};

    for (const key of [selected, neighbour]) {
      if (key) drawn[key] = contentsRef.current[key]?.getBoundingClientRect().height;
    }
    heights.set(drawn);
  });

  // The tab that was left is hidden now.
  useEffect(() => {
    scheduleOnUI(() => {
      "worklet";
      if (left.get()?.key !== selected) left.set(null);
    });
  }, [selected, left]);

  useAnimatedReaction(
    () => {
      const { at } = placed.get();
      const own = heights.get();

      return keptTabHeight({
        kept: kept.get(),
        scrolled: scrolled.get(),
        switchAt: switchAt.get(),
        room,
        // Until the tab switched to is drawn, the page has to hold still for both.
        height: Math.min(own[selected!] ?? 0, own[at!] ?? 0),
      });
    },
    (height) => {
      if (height === kept.get()) return;
      kept.set(height);
      if (height === 0) scheduleOnRN(setKeptHeight, 0);
    }
  );

  return {
    keptHeight,
    limits: { placed, kept, left, room },
    /** Draws what `keepForSwitch` gave, from the render that shows its tab. */
    setKeptHeight,
    /** Works out what a switch needs, for a tab of any height: the old one is still drawn. Called
     * before `placed` changes. */
    keepForSwitch: () => {
      "worklet";
      if (selected && placed.get().at === selected) left.set({ key: selected, limit: kept.get() });
      const height = keptTabHeight({
        scrolled: scrolled.get(),
        switchAt: switchAt.get(),
        room,
        height: undefined,
      });

      kept.set(height);

      return height;
    },
    /** The view around a tab's content, which is as tall as the tab is on its own. */
    setContent: (key: RecipeTabKey, view: Content | null) => {
      contentsRef.current[key] = view;
    },
    /** A drawn tab's content changed its height. */
    setHeight: (key: RecipeTabKey, height: number) =>
      heights.modify((all) => {
        "worklet";

        return { ...all, [key]: height };
      }),
  };
}
