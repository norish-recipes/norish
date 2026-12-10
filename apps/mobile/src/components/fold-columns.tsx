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
  at,
}: {
  left: ReactNode;
  right: ReactNode;
  className?: string;
  /** Where the parent puts this box, for one that knows; measured otherwise. */
  at?: number;
}) {
  const { unfolded, columns } = useWindowLayout();
  const ref = useRef<ComponentRef<typeof View>>(null);
  // Where the parent puts this box on screen; until measured, at the left column as most pages pad.
  const [measured, setMeasured] = useState(columns.left.left);
  const x = at ?? measured;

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
      ref={ref}
      onLayout={
        at === undefined
          ? () => ref.current?.measureInWindow((left) => setMeasured(left))
          : undefined
      }
    >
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
