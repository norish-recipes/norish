import React from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";

/** The ↖ after a row that puts its text in the search field to edit, without searching. */
export function FillArrow({
  label,
  testID,
  onPress,
}: {
  label: string;
  testID: string;
  onPress: () => void;
}) {
  const muted = useTokenColor("muted");

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={10}
      testID={testID}
      onPress={onPress}
    >
      <Ionicons
        color={muted}
        name="arrow-up"
        size={16}
        style={{ transform: [{ rotate: "-45deg" }] }}
      />
    </Pressable>
  );
}
