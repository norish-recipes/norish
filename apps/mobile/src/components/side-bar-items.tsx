import type { HeaderItem } from "@/lib/header-item";
import type { PageAction } from "@/lib/page-action";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTimersLabel, useTimersName } from "@/components/timer-glance";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { closeOpenRow } from "@/lib/open-row";
import { usePageAction } from "@/lib/page-action";
import { PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useWindowLayout } from "@/lib/window-layout";
import { Stack, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { timerGlance, useTimerStore } from "@norish/shared-react/recipes/timers";
import { formatTimerMs } from "@norish/shared/lib/helpers";

/** On a side-bar window, the page's action (the tab bar's, or `own`) as one custom label in the bottom
 * bar: iOS keeps it bottom right as glass beside Search, where an icon item would move into the side bar. */
export function PageActionBarItem({ action: own }: { action?: PageAction }) {
  const shown = usePageAction();
  const action = own ?? shown;
  const { barItems } = useWindowLayout();
  const [width, setWidth] = useState(0);

  if (!barItems || !action) return null;

  return (
    <>
      <Stack.Toolbar placement="bottom">
        {/* Pushed right, beside Search. */}
        <Stack.Toolbar.Spacer />
        {/* Absolute and sized in place: a remounted custom item never shows. */}
        <Stack.Toolbar.View>
          <View style={{ position: "absolute", width: width || 1, height: ACTION_HEIGHT }}>
            <ActionLabel action={action} />
          </View>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      {/* The item is outside React Native's layout, so an unseen copy here measures the label. */}
      <View
        accessibilityElementsHidden
        className="absolute top-0 left-0 opacity-0"
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        onLayout={(event) => setWidth(Math.ceil(event.nativeEvent.layout.width))}
      >
        <ActionLabel action={action} measuring />
      </View>
    </>
  );
}

const ACTION_HEIGHT = 48;

function ActionLabel({
  action: { icon, labelId, testID, route },
  measuring = false,
}: {
  action: PageAction;
  measuring?: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const accent = useAccentTextColor();
  const label = intl.formatMessage({ id: labelId });

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      className="flex-row items-center gap-2 self-start pr-[22px] pl-[18px]"
      style={{ height: ACTION_HEIGHT }}
      testID={measuring ? undefined : testID}
      onPress={() => {
        closeOpenRow();
        router.push(route);
      }}
    >
      <Ionicons color={accent} name={icon} size={22} />
      <Text
        className="text-[17px] font-semibold"
        maxFontSizeMultiplier={PILL_TEXT_SCALE}
        numberOfLines={1}
        style={{ color: accent }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** On a side-bar window, the timers as a clock whose system badge reads as the accessory's capsule;
 * it opens the timer list, or `onPress` where a screen has its own. */
export function useTimerBarItems(onPress?: () => void): HeaderItem[] {
  const intl = useIntl();
  const router = useRouter();
  const { barItems } = useWindowLayout();
  const timers = useTimerStore((state) => state.timers);
  const name = useTimersName();
  const spoken = useTimersLabel(timers);

  if (!barItems || timers.length === 0) return [];

  const { soonest, anyDone } = timerGlance(timers);
  const left = soonest
    ? formatTimerMs(soonest.remainingMs)
    : intl.formatMessage({ id: "common.timer.done" });

  return [
    {
      type: "button",
      label: name,
      icon: { type: "sfSymbol", name: "timer" },
      // A done timer beside a running one is the dot the accessory's capsule draws.
      badge: { value: anyDone && soonest ? `${left} •` : left },
      accessibilityLabel: spoken,
      identifier: "timer-badge",
      sharesBackground: false,
      onPress: onPress ?? (() => router.push("/timers")),
    },
  ];
}
