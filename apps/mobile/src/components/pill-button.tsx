import type { ComponentProps } from "react";
import React from "react";
import { Pressable, Text } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { PILL_TEXT_SCALE } from "@/lib/text-scale";

const TONE_TEXT = {
  default: "text-foreground font-medium",
  danger: "text-danger font-medium",
  accent: "text-accent-foreground font-semibold",
  link: "text-accent-text font-semibold",
} as const;

/** The kit's body pill: a solid 34 pt capsule with a small shadow, an optional accent icon before
 * its label; `danger` makes the label red, `link` accent ink, `accent` a solid accent 36 pt capsule.
 * It sits at the start of its row, `centred` on it, or as wide as it with `fill`. */
export function PillButton({
  label,
  accessibilityLabel,
  icon,
  tone = "default",
  centred = false,
  fill = false,
  className = "",
  disabled = false,
  testID,
  onPress,
}: {
  label: string;
  /** What a screen reader says, where the label alone does not tell which. */
  accessibilityLabel?: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  tone?: keyof typeof TONE_TEXT;
  centred?: boolean;
  fill?: boolean;
  className?: string;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  const accentText = useTokenColor("accent-text");

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={`${disabled ? "opacity-50" : ""} flex-row items-center justify-center gap-[7px] ${className} ${fill ? "justify-center self-stretch" : centred ? "self-center" : "self-start"} rounded-full shadow-sm ${tone === "accent" ? "bg-accent min-h-9 px-[15px]" : "bg-thumb min-h-[34px] px-3.5"}`}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
    >
      {icon ? <Ionicons color={accentText} name={icon} size={17} /> : null}
      <Text className={`text-[15px] ${TONE_TEXT[tone]}`} maxFontSizeMultiplier={PILL_TEXT_SCALE}>
        {label}
      </Text>
    </Pressable>
  );
}
