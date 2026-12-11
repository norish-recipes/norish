import { useEffect } from "react";
import { useAnimatedScrollHandler, useDerivedValue, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useWindowLayout } from "@/lib/window-layout";

/** A tab's list scroll, wired once: `onScroll` goes on a ScrollView (`CardList` sets `scrolled` from
 * its own), and `offset` (points scrolled past the rest under the bar, on the UI thread) drives the title. */
export function useTabScroll() {
  // The window's inset and a fixed bar, as the measured header height reads 0 on its first frame.
  const barBottom = useSafeAreaInsets().top + useWindowLayout().barHeight;
  const bar = useSharedValue(barBottom);
  // The list's own offset, or null at rest; an automatic inset rests the list at minus the bar's bottom.
  const scrolled = useSharedValue<number | null>(null);
  // A tab shown first after a rotation gets its inset a frame late, so the offset follows the bar.
  const offset = useDerivedValue(() => {
    const y = scrolled.get();

    return y === null ? 0 : y + bar.get();
  });

  useEffect(() => bar.set(barBottom), [bar, barBottom]);

  const onScroll = useAnimatedScrollHandler((event) => {
    scrolled.set(event.contentOffset.y);
  });

  return { offset, scrolled, onScroll, barBottom };
}

export type TabScroll = ReturnType<typeof useTabScroll>;
