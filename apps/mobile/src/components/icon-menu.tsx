import type { MenuItem } from "@/components/native-menu";
import type { ComponentProps } from "react";
import React from "react";
import { View } from "react-native";
import { Ionicons } from "@/components/icon";
import { iconCircle } from "@/components/icon-button";
import { NativeMenu } from "@/components/native-menu";
import { useTokenColor } from "@/hooks/use-token-color";

/** The kit's `IconButton` look (a solid 40 pt circle, never glass; a `field`'s beside one) opening
 * iOS's menu of `items`. */
export function IconMenu({
  icon,
  label,
  testID,
  items,
  field = false,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  testID: string;
  items: MenuItem[];
  field?: boolean;
}) {
  const color = useTokenColor("foreground");

  return (
    <NativeMenu items={items} label={label} testID={testID}>
      <View className={iconCircle(field ? "field" : "standard")}>
        <Ionicons color={color} name={icon} size={20} />
      </View>
    </NativeMenu>
  );
}
