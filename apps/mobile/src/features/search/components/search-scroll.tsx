import type { TabScroll } from "@/lib/use-tab-scroll";
import type { ComponentProps } from "react";
import React, { useEffect } from "react";
import Animated from "react-native-reanimated";
import { useWindowLayout } from "@/lib/window-layout";

/** Without a floating field a page ends 384 pt up, so its last rows scroll clear of the keyboard. */
const PAGE_END = 384;

/** A Search page's scroll, wired to the header as the other tabs' lists are: its offset fades the title and
 * a page that mounts at rest starts it from 0. `bottomInset` ends it above a floating field. */
export function SearchScroll({
  scroll,
  bottomInset = PAGE_END,
  ...props
}: ComponentProps<typeof Animated.ScrollView> & { scroll: TabScroll; bottomInset?: number }) {
  useEffect(() => scroll.scrolled.set(null), [scroll.scrolled]);
  const { barSide, endBleed } = useWindowLayout();

  return (
    <Animated.ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={scroll.onScroll}
      style={barSide.margin(-endBleed)}
      {...props}
      contentContainerStyle={{ paddingBottom: bottomInset }}
    />
  );
}
