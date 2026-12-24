import type { ReactNode } from "react";
import React from "react";
import { View } from "react-native";

/** The kit's solid round ground for a small icon or a spinner. */
export function IconDisc({ children }: { children: ReactNode }) {
  return (
    <View className="bg-thumb size-9 items-center justify-center rounded-full">{children}</View>
  );
}
