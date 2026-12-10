import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";

import { labelMargins, segmentStarts } from "@norish/shared-react/recipes";

import { useWidths } from "./use-widths";

type SplitBarSegment = {
  key: string;
  /** Its share of the bar, in any unit the segments share. */
  weight: number;
  /** A theme background class, such as `bg-warning`. */
  colorClassName: string;
  name: string;
  value: ReactNode;
  testID?: string;
};

/** The bar's `gap-1` and the labels' `gap-x-3`, in points. */
const BAR_GAP = 4;
const LABEL_GAP = 12;

/** The coloured segments, sized by weight alone; a zero weight draws none. */
function Bar({ segments }: { segments: SplitBarSegment[] }) {
  return (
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
  );
}

function Value({ value }: { value: ReactNode }) {
  return typeof value === "string" ? (
    <Text className="text-foreground text-sm font-semibold">{value}</Text>
  ) : (
    value
  );
}

/** One bar split by weight, each name and value under its own segment where it has room; a zero
 * weight keeps its label, and labels that cannot share a line wrap. */
export function ColumnSplitBar({
  label,
  segments,
}: {
  label: string;
  segments: SplitBarSegment[];
}) {
  const [widths, record] = useWidths();
  // The labels' widths by segment, and the label row's own.
  const row = widths.row ?? 0;
  const measured = row > 0 && segments.every((segment) => widths[segment.key]);
  const margins = measured
    ? labelMargins(
        segmentStarts(
          segments.map((segment) => segment.weight),
          row,
          BAR_GAP
        ),
        segments.map((segment) => widths[segment.key]!),
        LABEL_GAP,
        row
      )
    : null;

  return (
    <View accessible accessibilityLabel={label} accessibilityRole="image" className="gap-2">
      <Bar segments={segments} />
      <View
        className={`flex-row gap-x-3 gap-y-1 ${margins ? "" : "flex-wrap"}`}
        // A hidden tab reports no width; the last one stands.
        onLayout={({ nativeEvent: { layout } }) => layout.width && record("row", layout.width)}
      >
        {segments.map((segment, index) => (
          <View
            key={segment.key}
            className="max-w-full shrink-0 flex-row flex-wrap items-baseline gap-x-1.5"
            style={{ marginStart: margins?.[index] ?? 0 }}
            testID={`split-label-${segment.key}`}
            onLayout={({ nativeEvent: { layout } }) =>
              layout.width && record(segment.key, layout.width)
            }
          >
            <Text className="text-muted text-sm">{segment.name}</Text>
            <Value value={segment.value} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** The same bar with its labels at its two ends; `atEnd` keeps a last label at the end. */
export function EndSplitBar({
  label,
  segments,
}: {
  label: string;
  segments: (SplitBarSegment & { atEnd?: boolean })[];
}) {
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="image" className="gap-2">
      <Bar segments={segments} />
      <View className="flex-row flex-wrap justify-between gap-x-4 gap-y-1">
        {segments.map((segment, index) => (
          <View
            key={segment.key}
            className={`flex-row items-baseline gap-1 ${segment.atEnd && index === segments.length - 1 ? "ms-auto" : ""}`}
          >
            <Text className="text-muted text-sm">{segment.name}</Text>
            <Text className="text-muted text-sm">{segment.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
