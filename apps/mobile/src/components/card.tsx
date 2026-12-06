import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { SliceHairline } from "@/components/slice-row";
import { useTokenColor } from "@/hooks/use-token-color";

/** The kit's one card: rows on a solid sand card with a hairline edge, or with `surface` on the
 * edgeless surface the recipe cards use. */
export function Card({
  children,
  surface = false,
  testID,
}: {
  children: ReactNode;
  surface?: boolean;
  testID?: string;
}) {
  return (
    <View
      className={`overflow-hidden ${surface ? "bg-surface rounded-[20px]" : "bg-sand border-stroke rounded-[22px] border-[0.5px]"}`}
      testID={testID}
    >
      {children}
    </View>
  );
}

/** A card row: its label, a `value` (with a Store's dot), then a chevron where `onPress` opens a
 * choice, or `children` as the end. An `icon` or a 40 pt `media` picture goes before the label (and
 * a `hint` under it), a `leading` node (a choice's dot) before it at the row's own height; the
 * hairline above all but the `first` starts at the label. An `after` button sits beside the
 * pressable row, so a screen reader reaches it on its own. */
export function CardRow({
  label,
  hint,
  icon,
  media,
  leading,
  value,
  detail,
  valueLines = 1,
  labelLines,
  dotColor,
  first = false,
  disabled = false,
  selected,
  chevron = true,
  testID,
  onPress,
  children,
  after,
}: {
  label: ReactNode;
  hint?: ReactNode;
  icon?: ComponentProps<typeof Ionicons>["name"];
  media?: ReactNode;
  leading?: ReactNode;
  value?: string;
  /** A muted second line under the value, which may run to `valueLines` lines. */
  detail?: ReactNode;
  valueLines?: number;
  /** Truncates the label to this many lines; it wraps unless given. */
  labelLines?: number;
  dotColor?: string;
  first?: boolean;
  /** Dimmed to 40% and gives no press. */
  disabled?: boolean;
  /** The row's selected state for a choice list. */
  selected?: boolean;
  /** The chevron a pressable row ends with; false where its `children` end it, as a choice's check. */
  chevron?: boolean;
  testID?: string;
  onPress?: () => void;
  children?: ReactNode;
  after?: ReactNode;
}) {
  const muted = useTokenColor("muted");
  const accentText = useTokenColor("accent-text");
  const tall = icon || media;
  const className = `${tall ? "min-h-[60px]" : "min-h-[52px]"} flex-row items-center gap-3 px-4 ${after ? "flex-1" : ""} ${disabled ? "opacity-40" : ""}`;
  const hairline = <SliceHairline first={first} tall={Boolean(tall)} />;
  const content = (
    <>
      {after ? null : hairline}
      {icon ? (
        <View className="size-10 items-center justify-center">
          <Ionicons color={accentText} name={icon} size={23} />
        </View>
      ) : null}
      {media}
      {leading}
      {hint ? (
        <View className="min-w-0 flex-1 gap-px">
          <Text className="text-foreground text-base" numberOfLines={labelLines}>
            {label}
          </Text>
          <Text className="text-muted text-sm">{hint}</Text>
        </View>
      ) : (
        <Text className="text-foreground flex-1 text-base" numberOfLines={labelLines}>
          {label}
        </Text>
      )}
      {dotColor ? (
        <View className="size-2.5 rounded-full" style={{ backgroundColor: dotColor }} />
      ) : null}
      {value === undefined ? null : (
        <View className="max-w-[62%] items-end gap-px">
          <Text className="text-muted text-base" numberOfLines={valueLines}>
            {value}
          </Text>
          {detail ? (
            <Text className="text-muted text-[13px]" numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
      )}
      {children}
      {onPress && chevron ? <Ionicons color={muted} name="chevron-forward" size={16} /> : null}
    </>
  );

  const row = onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      className={className}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
    >
      {content}
    </Pressable>
  ) : (
    <View className={className} testID={testID}>
      {content}
    </View>
  );

  return after ? (
    <View className="flex-row items-center pr-0.5">
      {hairline}
      {row}
      {after}
    </View>
  ) : (
    row
  );
}
