import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";

/** One section's plain card: a title or a control with room for another beside it, then its content. */
export function SectionCard({
  title,
  name,
  left,
  right,
  children,
  testID,
}: {
  /** What VoiceOver calls a card that draws no title. */
  name?: string;
  title?: string;
  /** A control in the title's place. */
  left?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View
      className={`bg-surface rounded-3xl px-4.5 pt-2 ${children ? "pb-4" : "pb-2"}`}
      testID={testID}
    >
      {name ? (
        // A point to land on: VoiceOver skips a view with no size.
        <View
          accessible
          accessibilityLabel={name}
          accessibilityRole="header"
          className="absolute size-px"
        />
      ) : null}
      {title || left || right ? (
        <View className="min-h-[52px] flex-row flex-wrap items-center justify-between gap-2">
          {title ? (
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              className="text-foreground shrink text-xl font-semibold tracking-[-0.4px]"
            >
              {title}
            </Text>
          ) : (
            // An empty view keeps a lone control at the far end.
            (left ?? <View />)
          )}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}
