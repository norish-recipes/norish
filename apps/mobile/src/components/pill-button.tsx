import type { ComponentProps } from "react";
import type { Insets } from "react-native";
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

/** The kit's body pill: `accent` is solid, `compact` trims its sides for a narrow card and shrinks its label
 * to one line. It sits at the start of its row, `centred` on it, or as wide as it with `fill`. */
export function PillButton({
  label,
  accessibilityLabel,
  icon,
  tone = "default",
  centred = false,
  fill = false,
  compact = false,
  className = "",
  disabled = false,
  hitSlop,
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
  compact?: boolean;
  className?: string;
  disabled?: boolean;
  /** Reach past its edges, inside its parent, where it is smaller than a 44 pt target. */
  hitSlop?: Insets;
  testID?: string;
  onPress: () => void;
}) {
  const accentText = useTokenColor("accent-text");

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={`${disabled ? "opacity-50" : ""} flex-row items-center justify-center gap-[7px] ${className} ${fill ? "justify-center self-stretch" : centred ? "self-center" : "self-start"} rounded-full shadow-sm ${tone === "accent" ? "bg-accent min-h-9 px-[15px]" : `bg-thumb min-h-[34px] ${compact ? "px-2.5" : "px-3.5"}`}`}
      disabled={disabled}
      hitSlop={hitSlop}
      testID={testID}
      onPress={onPress}
    >
      {icon ? <Ionicons color={accentText} name={icon} size={17} /> : null}
      <Text
        adjustsFontSizeToFit={compact}
        className={`text-[15px] ${TONE_TEXT[tone]}`}
        maxFontSizeMultiplier={PILL_TEXT_SCALE}
        minimumFontScale={compact ? 0.5 : undefined}
        numberOfLines={compact ? 1 : undefined}
      >
        {label}
      </Text>
    </Pressable>
  );
}
