import type { ComponentRef, ReactNode } from "react";
import React, { useRef, useState } from "react";
import { View } from "react-native";
import { useWindowLayout } from "@/lib/window-layout";

/** `left` and `right` side by side on an unfolded Duo, each on its column whatever the parent's padding;
 * one after the other otherwise. `className` spaces what a column stacks. */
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
  const ref = useRef<ComponentRef<typeof View>>(null);
  // Where the parent puts this box on screen; until measured, at the left column as most pages pad.
  const [x, setX] = useState(columns.left.left);

  if (!unfolded) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }

  return (
    <View ref={ref} onLayout={() => ref.current?.measureInWindow((at) => setX(at))}>
      <View className="flex-row" style={{ marginLeft: columns.left.left - x }}>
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
    </View>
  );
}
