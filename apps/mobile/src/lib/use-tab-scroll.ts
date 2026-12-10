import { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useWindowLayout } from "@/lib/window-layout";

/** A tab's list scroll, wired once: `onScroll` goes on a ScrollView (`CardList` sets `offset` from its
 * own), and `offset` (points scrolled past the rest under the bar, on the UI thread) drives the title. */
export function useTabScroll() {
  // The window's inset and a fixed bar, as the measured header height reads 0 on its first frame.
  const barBottom = useSafeAreaInsets().top + useWindowLayout().barHeight;
  const offset = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler((event) => {
    // An automatic inset rests the list at minus the bar's bottom.
    offset.set(event.contentOffset.y + barBottom);
  });

  return { offset, onScroll, barBottom };
}

export type TabScroll = ReturnType<typeof useTabScroll>;
