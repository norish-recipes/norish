import React from "react";
import { I18nManager, Pressable } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";

/** The ↖ after a row that puts its text in the search field to edit, without searching. It points
 * at the field's start, top-right where the layout mirrors. */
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
      className="size-11 items-center justify-center"
      testID={testID}
      onPress={onPress}
    >
      <Ionicons
        color={muted}
        name="arrow-up"
        size={16}
        style={{ transform: [{ rotate: I18nManager.isRTL ? "45deg" : "-45deg" }] }}
      />
    </Pressable>
  );
}
