import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import React from "react";
import { ScrollView } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useWindowLayout } from "@/lib/window-layout";

export type PaneRow = { top: number; height: number };

/** How far a pane slides down its row so it stays `inset` under the screen's top, never past the
 * row's end. */
export function pinnedOffset(scrolled: number, inset: number, row: PaneRow, pane: number) {
  "worklet";

  return Math.min(Math.max(scrolled + inset - row.top, 0), Math.max(row.height - pane, 0));
}

/** A pane that, `pinned`, stays in view while its page scrolls past `row`, scrolling its own
 * content when it is taller than the screen; otherwise it lies in the page as it is. */
export function PinnedPane({
  pinned,
  scrolled,
  row,
  children,
}: {
  pinned: boolean;
  scrolled: SharedValue<number>;
  row: SharedValue<PaneRow>;
  children: ReactNode;
}) {
  const { pinnedPane } = useWindowLayout();
  const height = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: pinned
          ? pinnedOffset(scrolled.get(), pinnedPane.top, row.get(), height.get())
          : 0,
      },
    ],
  }));

  return (
    <Animated.View style={style} onLayout={(event) => height.set(event.nativeEvent.layout.height)}>
      <ScrollView
        bounces={false}
        className="rounded-3xl"
        scrollEnabled={pinned}
        // Pinned it lies beside the tab switch, whose taps iOS would take for it.
        scrollsToTop={false}
        showsVerticalScrollIndicator={false}
        style={pinned ? { maxHeight: pinnedPane.maxHeight } : undefined}
        testID={pinned ? "recipe-pinned-pane" : undefined}
      >
        {children}
      </ScrollView>
    </Animated.View>
  );
}
