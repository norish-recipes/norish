import type { ReactNode } from "react";
import React from "react";
import { View } from "react-native";

/** Lays its children out unseen, each at its own width, so they can be measured. */
export function Ruler({ children }: { children: ReactNode }) {
  return (
    <View
      aria-hidden
      className="absolute h-0 w-[9999px] items-start overflow-hidden opacity-0"
      pointerEvents="none"
    >
      {children}
    </View>
  );
}
