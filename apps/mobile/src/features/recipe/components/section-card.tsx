import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";

/** One section's plain card: a title with room for a control beside it, then its content. */
export function SectionCard({
  title,
  name,
  right,
  children,
  testID,
}: {
  /** What VoiceOver calls a card that draws no title. */
  name?: string;
  title?: ReactNode;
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
        // Drawn clear rather than hidden: VoiceOver skips a view with no opacity.
        <Text
          accessibilityRole="header"
          className="absolute size-px overflow-hidden text-transparent"
        >
          {name}
        </Text>
      ) : null}
      {title || right ? (
        <View className="min-h-[52px] flex-row flex-wrap items-center justify-between gap-2">
          {typeof title === "string" ? (
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              className="text-foreground shrink text-xl font-semibold tracking-[-0.4px]"
            >
              {title}
            </Text>
          ) : (
            title
          )}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}
