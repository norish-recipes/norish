import type { ComponentProps } from "react";
import React from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";

const TONE_TOKEN = { default: "foreground", accent: "accent-text", danger: "danger" } as const;

const CIRCLES = {
  small: "bg-thumb shadow-sm size-7",
  standard: "bg-thumb shadow-sm size-10",
  field: "bg-sand border-stroke size-12 border-[0.5px]",
  disc: "bg-thumb size-9",
};

/** The round ground of an icon: a button's or menu's, solid with a small shadow, or beside a `field`
 * as tall as it and in its fill; a `disc` holds an icon or a spinner that isn't pressed. */
export const iconCircle = (size: keyof typeof CIRCLES) =>
  `items-center justify-center rounded-full ${CIRCLES[size]}`;

/** The kit's body icon button: a solid 40 pt circle with a small shadow, never glass; `small` is
 * the 28 pt one on a photo, `field` the 48 pt one in a field's fill beside it. A `disabled` one
 * is dimmed to 40% and gives no press. */
export function IconButton({
  icon,
  label,
  testID,
  tone = "default",
  small = false,
  field = false,
  disabled = false,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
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
      <Ionicons color={color} name={icon} size={small ? 14 : 20} />
    </Pressable>
  );
}
