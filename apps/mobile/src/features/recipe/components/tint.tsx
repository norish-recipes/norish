import type { ReactNode } from "react";
import React, { createContext, use } from "react";
import { Text, View } from "react-native";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";

import type { DishTint } from "../utils/dish-tint";

/** The page's Dish Colour tint, or null on the plain theme. */
export const TintContext = createContext<DishTint | null>(null);

export const useTint = () => use(TintContext);

/** One section's plain card: a title with room for a control beside it, then its content. */
export function SectionCard({
  title,
  right,
  children,
  testID,
}: {
  title?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View
      className={`bg-surface rounded-3xl px-[18px] pt-2 ${children ? "pb-4" : "pb-2"}`}
      testID={testID}
    >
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
