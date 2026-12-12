import type { HeaderItem } from "@/lib/header-item";
import type { PageAction } from "@/lib/page-action";
import type { ComponentRef } from "react";
import React, { useRef, useState } from "react";
import { I18nManager, Text, View } from "react-native";
import { GlassSurface } from "@/components/glass";
import { Ionicons } from "@/components/icon";
import { PressableScale } from "@/components/pressable-scale";
import { useTimersLabel, useTimersName } from "@/components/timer-glance";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { closeOpenRow } from "@/lib/open-row";
import { usePageAction } from "@/lib/page-action";
import { PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useWindowLayout } from "@/lib/window-layout";
import { useIsFocused, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { timerGlance, useTimerStore } from "@norish/shared-react/recipes/timers";
import { formatTimerMs } from "@norish/shared/lib/helpers";

/** On a side-bar window, the page's action (the tab bar's, or `own`) as a glass pill bottom right,
 * beside Search. */
export function PageActionBarItem({ action: own }: { action?: PageAction }) {
  const intl = useIntl();
  const router = useRouter();
  const accent = useAccentTextColor();
  const shown = usePageAction();
  const focused = useIsFocused();
  const [kept, setKept] = useState<PageAction | null>(null);
  const action = own ?? kept;
  const { actionPill, width, height } = useWindowLayout();
  // Where the parent sits in the window, so the pill takes the window's corner from any pane.
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });

  // A page another one slides over keeps its own action, not a second copy of the new page's.
  if (focused && shown !== kept) setKept(shown);

  if (!actionPill || !action) return null;
  const label = intl.formatMessage({ id: action.labelId });

  return (
    <View
      ref={anchorRef}
      className="absolute inset-0 z-10"
      pointerEvents="box-none"
      onLayout={() =>
        anchorRef.current?.measureInWindow((x, y, wide) =>
          // In right to left `left` counts from the right edge, which the window measure does not.
          setOrigin({ x: I18nManager.isRTL ? width - x - wide : x, y })
        )
      }
    >
      <View
        className="absolute"
        pointerEvents="box-none"
        style={{ left: -origin.x, top: -origin.y, width, height }}
      >
        <View className="absolute" style={actionPill}>
          <PressableScale
            accessibilityLabel={label}
            accessibilityRole="button"
            className="flex-1 flex-row items-center justify-center gap-2 rounded-full px-5"
            testID={action.testID}
            onPress={() => {
              closeOpenRow();
              router.push(action.route);
            }}
          >
            <GlassSurface radius={actionPill.height / 2} />
            <Ionicons color={accent} name={action.icon} size={22} />
            <Text
              className="text-[17px] font-semibold"
              maxFontSizeMultiplier={PILL_TEXT_SCALE}
              numberOfLines={1}
              style={{ color: accent }}
            >
              {label}
            </Text>
          </PressableScale>
        </View>
      </View>
    </View>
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
