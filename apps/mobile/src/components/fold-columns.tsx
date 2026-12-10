import type { ReactNode } from "react";
import React from "react";
import { View } from "react-native";
import { useWindowLayout } from "@/lib/window-layout";

/** `left` and `right` side by side on an unfolded Duo, split on the fold; one after the other otherwise.
 * `className` spaces what a column stacks. */
export function FoldColumns({
  left,
  right,
  className,
}: {
  left: ReactNode;
  right: ReactNode;
  className?: string;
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
    <View className="flex-row" style={{ gap: columns.gutter }}>
      <View className={className} style={{ width: columns.left.width }}>
        {left}
      </View>
      <View className={className} style={{ width: columns.right.width }}>
        {right}
      </View>
    </View>
  );
}
