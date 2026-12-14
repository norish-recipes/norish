import type { ComponentProps } from "react";
import React from "react";
import { View } from "react-native";
import { CardRow } from "@/components/card";
import { useLargeText } from "@/hooks/use-large-text";

/** A card row whose controls go under its text at accessibility text sizes: beside it they would
 * split its words or leave the card. */
export function StackingRow({ children, after, ...row }: ComponentProps<typeof CardRow>) {
  const stacked = useLargeText();

  if (!stacked) {
    return (
      <CardRow {...row} after={after}>
        {children}
      </CardRow>
    );
  }

  return (
    <View>
      <CardRow {...row} />
      <View className="flex-row flex-wrap items-center gap-3 px-4 pb-3">
        {children}
        {after}
      </View>
    </View>
  );
}
