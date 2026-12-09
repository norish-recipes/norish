import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";

export type SplitBarSegment = {
  key: string;
  /** Its share of the bar, in any unit the segments share. */
  weight: number;
  /** A theme background class, such as `bg-warning`. */
  colorClassName: string;
  name: string;
  value: ReactNode;
  testID?: string;
};

/** One bar split into coloured segments sized by weight alone, every name and value in a wrapping
 * row of their own beneath it; a zero weight draws no segment but keeps its label. */
export function SplitBar({ label, segments }: { label: string; segments: SplitBarSegment[] }) {
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="image" className="gap-2">
      <View className="h-2 flex-row gap-1">
        {segments
          .filter((segment) => segment.weight > 0)
          .map((segment) => (
            <View
              key={segment.key}
              className={`rounded-full ${segment.colorClassName}`}
              style={{ flex: segment.weight }}
              testID={segment.testID}
            />
          ))}
      </View>
      <View className="flex-row flex-wrap justify-between gap-x-4 gap-y-1">
        {segments.map((segment) => (
          <View key={segment.key} className="flex-row items-center gap-1.5">
            <View className={`size-2 rounded-full ${segment.colorClassName}`} />
            <Text className="text-muted text-sm">{segment.name}</Text>
            {typeof segment.value === "string" ? (
              <Text className="text-foreground text-sm font-semibold">{segment.value}</Text>
            ) : (
              segment.value
            )}
          </View>
        ))}
      </View>
    </View>
  );
}
