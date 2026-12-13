import type { SharedValue } from "react-native-reanimated";
import { useState } from "react";
import { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { RecipeTabKey } from "@norish/shared-react/recipes";
import { keptTabHeight } from "@norish/shared-react/recipes";

/** The height the tabs are kept at by `keptTabHeight`. The UI thread works it out and a render draws
 * it, as it has to appear together with the tab that needs it. */
export function useKeptTabHeight({
  selected,
  placed,
  room,
  scrolled,
  stuckAt,
}: {
  /** The tab the last render shows. */
  selected: RecipeTabKey | undefined;
  /** `at` is the tab switched to, which a render shows a little later. */
  placed: Pick<SharedValue<{ at: RecipeTabKey | undefined }>, "get">;
  /** The height that fills the window under a stuck switch. */
  room: number;
  scrolled: SharedValue<number>;
  /** How far the page is scrolled once the switch sticks. */
  stuckAt: SharedValue<number>;
}) {
  const heights = useSharedValue<Partial<Record<RecipeTabKey, number>>>({});
  const kept = useSharedValue(0);
  const [keptHeight, setKeptHeight] = useState(0);

  useAnimatedReaction(
    () => {
      const { at } = placed.get();
      const own = heights.get();

      return keptTabHeight({
        kept: kept.get(),
        scrolled: scrolled.get(),
        stuckAt: stuckAt.get(),
        room,
        // Until the tab switched to is drawn, the page has to hold still for both.
        height: Math.min(own[selected!] ?? 0, own[at!] ?? 0),
      });
    },
    (height) => {
      if (height === kept.get()) return;
      kept.set(height);
      scheduleOnRN(setKeptHeight, height);
    }
  );

  return {
    keptHeight,
    /** Draws what `keepFor` gave, from the render that shows its tab. */
    setKeptHeight,
    /** Works out what a switch to `key` needs. A hidden tab's height may be from before a fold, so it
     * counts as unknown until the tab is laid out. */
    keepFor: (key: RecipeTabKey) => {
      "worklet";
      heights.modify((all) => {
        "worklet";

        return { ...all, [key]: undefined };
      });
      const height = keptTabHeight({
        scrolled: scrolled.get(),
        stuckAt: stuckAt.get(),
        room,
        height: undefined,
      });

      kept.set(height);

      return height;
    },
    setHeight: (key: RecipeTabKey, height: number) =>
      heights.modify((all) => {
        "worklet";

        return { ...all, [key]: height };
      }),
  };
}
