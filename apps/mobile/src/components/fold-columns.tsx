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
  /** Where the parent puts this box, from where a page clear of the side bar starts; left out on a
   * page with 20 pt sides, whose rows start on the first column already. */
  at?: number;
}) {
  const { unfolded, columns, foldGutter } = useWindowLayout();

  if (!unfolded) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }

  return (
    <View
      className="flex-row"
      style={{ marginLeft: at === undefined ? 0 : columns.left.left - at }}
    >
      <View className={className} style={{ width: columns.left.width }}>
        {left}
      </View>
      <View
        className={className}
        style={{
          marginLeft: foldGutter,
          width: columns.right.width,
        }}
      >
        {right}
      </View>
    </View>
  );
}
