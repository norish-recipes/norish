import type { ReactNode } from "react";
import React from "react";
import { View } from "react-native";
import { useWindowLayout } from "@/lib/window-layout";

/** `left` and `right` side by side on an unfolded Duo, each on its column whatever the parent's padding;
 * one after the other otherwise. `className` spaces what a column stacks. */
export function FoldColumns({
  left,
  right,
  className,
  at,
}: {
  left: ReactNode;
  right: ReactNode;
  className?: string;
  /** Where the parent puts this box, from the screen's left edge: its padding on a full-width page. */
  at: number;
}) {
  const { unfolded, columns } = useWindowLayout();

  if (!unfolded) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }

  return (
    <View className="flex-row" style={{ marginLeft: columns.left.left - at }}>
      <View className={className} style={{ width: columns.left.width }}>
        {left}
      </View>
      <View
        className={className}
        style={{
          marginLeft: columns.right.left - columns.left.left - columns.left.width,
          width: columns.right.width,
        }}
      >
        {right}
      </View>
    </View>
  );
}
