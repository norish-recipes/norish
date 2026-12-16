import type { ComponentProps } from "react";
import React from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { Host, Image } from "@expo/ui/swift-ui";

const TONE_TOKEN = { default: "foreground", accent: "accent-text", danger: "danger" } as const;

/** The circle of an icon button or menu: solid with a small shadow, or beside a `field` as tall
 * as it and in its fill. */
export const iconCircle = (size: "small" | "field" | "standard") =>
  `items-center justify-center rounded-full ${
    size === "field"
      ? "bg-sand border-stroke size-12 border-[0.5px]"
      : `bg-thumb shadow-sm ${size === "small" ? "size-7" : "size-10"}`
  }`;

/** The kit's body icon button: a solid 40 pt circle with a small shadow, never glass; `small` is
 * the 28 pt one on a photo, `field` the 48 pt one in a field's fill beside it. A `disabled` one
 * is dimmed to 40% and gives no press. */
export function IconButton({
  icon,
  symbol,
  label,
  testID,
  tone = "default",
  small = false,
  field = false,
  disabled = false,
  onPress,
}: (
  | { icon: ComponentProps<typeof Ionicons>["name"]; symbol?: never }
  /** An SF Symbol, where Ionicons has no glyph for it. */
  | { symbol: ComponentProps<typeof Image>["systemName"]; icon?: never }
) & {
  label: string;
  testID?: string;
  tone?: keyof typeof TONE_TOKEN;
  small?: boolean;
  field?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const color = useTokenColor(TONE_TOKEN[tone]);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={`${iconCircle(small ? "small" : field ? "field" : "standard")} ${disabled ? "opacity-40" : ""}`}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
    >
      {icon ? (
        <Ionicons color={color} name={icon} size={small ? 14 : 20} />
      ) : (
        <Host matchContents pointerEvents="none">
          <Image color={color} size={small ? 14 : 18} systemName={symbol} />
        </Host>
      )}
    </Pressable>
  );
}
