import type { GroceriesSection } from "@/lib/groceries-section";
import type { HeaderItem } from "@/lib/header-item";
import type { DerivedValue } from "react-native-reanimated";
import React from "react";
import { View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from "react-native-reanimated";
import { MaterialCommunityIcons } from "@/components/material-icon";
import { Segmented } from "@/components/segmented";
import { useWindowLayout } from "@/lib/window-layout";
import { useIntl } from "react-intl";

// The switch's height, over which it fades as it rises under the bar.
const SWITCH_HEIGHT = 44;

/** The two segments of the switch, as a Segmented draws them. */
function SwitchSegments({
  section,
  onChange,
}: {
  section: GroceriesSection;
  onChange: (section: GroceriesSection) => void;
}) {
  const intl = useIntl();

  return (
    <Segmented
      segments={[
        {
          value: "list",
          label: intl.formatMessage({ id: "groceries.page.title" }),
          icon: (color) => (
            <MaterialCommunityIcons color={color} name="clipboard-check-outline" size={20} />
          ),
          testID: "groceries-switch-list",
        },
        {
          value: "pantry",
          label: intl.formatMessage({ id: "groceries.page.pantry" }),
          icon: (color) => (
            <MaterialCommunityIcons color={color} name="archive-outline" size={20} />
          ),
          testID: "groceries-switch-pantry",
        },
      ]}
      tabsLabel={intl.formatMessage({ id: "groceries.page.title" })}
      testID="groceries-switch"
      value={section}
      onChange={onChange}
    />
  );
}

/** The switch's width in the bar of an unfolded Duo, as drawn. */
const BAR_WIDTH = 300;

/** The switch as a header item beside the account menu. */
export const listSwitchItem = (
  section: GroceriesSection,
  onChange: (section: GroceriesSection) => void
): HeaderItem => ({
  type: "custom",
  element: (
    <View style={{ width: BAR_WIDTH }}>
      <SwitchSegments section={section} onChange={onChange} />
    </View>
  ),
  hidesSharedBackground: true,
});

/** The switch between the list and the Pantry, drawn once over both lists so its thumb slides while
 * the page does; it rides `offset`, the shown list's scroll, as if it sat in that list's header. */
export function ListSwitch({
  section,
  offset,
  top,
  onChange,
}: {
  section: GroceriesSection;
  offset: DerivedValue<number>;
  top: number;
  onChange: (section: GroceriesSection) => void;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(offset.get(), [0, SWITCH_HEIGHT], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: -offset.get() }],
    // Faded under the bar, it no longer takes the bar's touches.
    pointerEvents: offset.get() >= SWITCH_HEIGHT ? ("none" as const) : ("box-none" as const),
  }));

  return (
    <Animated.View className="absolute inset-x-0 z-10 px-5" style={[{ top }, style]}>
      <SwitchSegments section={section} onChange={onChange} />
    </Animated.View>
  );
}

/** The room atop each list's header that the switch rides over: its height and the gap below it. */
export function ListSwitchSpace() {
  // Unfolded the switch is in the bar, so the lists start under it.
  if (useWindowLayout().unfolded) return null;

  return <View style={{ height: SWITCH_HEIGHT + 20 }} />;
}
