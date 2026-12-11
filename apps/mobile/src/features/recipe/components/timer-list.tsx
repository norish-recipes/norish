import React, { useEffect, useEffectEvent, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { GlassSurface } from "@/components/glass";
import { Ionicons } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { PressableScale } from "@/components/pressable-scale";
import { SliceHairline } from "@/components/slice-row";
import { TimerRing } from "@/components/timer-ring";
import { lightImpact } from "@/lib/haptics";
import { useWindowLayout } from "@/lib/window-layout";
import * as Notifications from "expo-notifications";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { Timer } from "@norish/shared-react/recipes/timers";
import { sortTimers, timerAdjustStep, useTimerStore } from "@norish/shared-react/recipes/timers";
import { formatTimerMs } from "@norish/shared/lib/helpers";

import { toggleTimer } from "../utils/toggle-timer";

/** The open list's corner radius, the pill's grown and the side bar's alike. */
export const LIST_RADIUS = 26;

function TimerRow({
  timer,
  first,
  onOpen,
  wrap,
}: {
  timer: Timer;
  first: boolean;
  onOpen?: (timer: Timer) => void;
  wrap: boolean;
}) {
  const intl = useIntl();
  const resetTimer = useTimerStore((state) => state.resetTimer);
  const removeTimer = useTimerStore((state) => state.removeTimer);
  const adjustTimer = useTimerStore((state) => state.adjustTimer);
  const [accent, accentForeground] = useThemeColor(["accent", "accent-foreground"] as const);
  const done = timer.status === "completed";
  const step = timerAdjustStep(timer.originalDurationMs);
  const stepText = formatTimerMs(step);
  const named = { timer: timer.label, recipe: timer.recipeName ?? timer.label };
  const openLabel =
    timer.stepIndex === undefined
      ? intl.formatMessage({ id: "recipes.cookMode.openTimer" }, named)
      : intl.formatMessage(
          { id: "recipes.cookMode.openTimerAtStep" },
          { ...named, number: timer.stepIndex + 1 }
        );

  return (
    <View
      className={`flex-row items-center gap-1.5 py-2 pr-3 pl-4 ${wrap ? "flex-wrap justify-end" : ""}`}
      testID={`timer-row-${timer.id}`}
    >
      <SliceHairline first={first} />
      {/* Cook mode's own pill has nothing to open, so its rows are no button. */}
      <PressableScale
        accessibilityLabel={onOpen ? openLabel : undefined}
        accessibilityRole={onOpen ? "button" : undefined}
        className={`min-w-0 flex-row items-center gap-1.5 self-stretch ${wrap ? "w-full" : "flex-1"}`}
        disabled={!onOpen}
        testID={`timer-open-${timer.id}`}
        onPress={() => onOpen?.(timer)}
      >
        <View className="w-[30px] items-center">
          {done ? (
            <View className="bg-accent size-6 items-center justify-center rounded-full">
              <Ionicons color={accentForeground} name="checkmark" size={14} />
            </View>
          ) : (
            <TimerRing
              color={accent}
              left={timer.remainingMs / timer.originalDurationMs}
              size={28}
              stroke={3}
            />
          )}
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-foreground text-[15px] font-semibold" numberOfLines={1}>
            {timer.label}
          </Text>
          {timer.recipeName ? (
            <Text className="text-muted text-[13px]" numberOfLines={2}>
              {timer.recipeName}
            </Text>
          ) : null}
        </View>
        <Text
          className={`text-xl font-semibold ${done ? "text-accent-text" : timer.status === "paused" ? "text-muted" : "text-foreground"}`}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {done
            ? intl.formatMessage({ id: "common.timer.done" })
            : formatTimerMs(timer.remainingMs)}
        </Text>
      </PressableScale>
      {done ? (
        <IconButton
          icon="refresh"
          label={intl.formatMessage({ id: "recipes.cookMode.restartTimer" })}
          onPress={() => {
            resetTimer(timer.id);
            toggleTimer(timer.id, false);
          }}
        />
      ) : (
        <>
          <IconButton
            icon="remove"
            label={intl.formatMessage({ id: "recipes.cookMode.decreaseTimer" }, { time: stepText })}
            onPress={() => adjustTimer(timer.id, -step)}
          />
          <IconButton
            icon="add"
            label={intl.formatMessage({ id: "recipes.cookMode.increaseTimer" }, { time: stepText })}
            onPress={() => adjustTimer(timer.id, step)}
          />
          <IconButton
            icon={timer.status === "running" ? "pause" : "play"}
            label={intl.formatMessage(
              {
                id:
                  timer.status === "running"
                    ? "recipes.cookMode.pauseTimer"
                    : "recipes.cookMode.resumeTimer",
              },
              { time: formatTimerMs(timer.remainingMs) }
            )}
            onPress={() => toggleTimer(timer.id, timer.status === "running")}
          />
        </>
      )}
      <IconButton
        icon="close"
        label={intl.formatMessage({ id: "recipes.cookMode.dismissTimer" })}
        tone="danger"
        onPress={() => removeTimer(timer.id)}
      />
    </View>
  );
}

/** Whether the reader refused notifications, so timers ring only in the app. */
function useNotificationsRefused(): boolean {
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    void Notifications.getPermissionsAsync().then(
      (permission) => setRefused(permission.status === "denied"),
      () => setRefused(false)
    );
  }, []);

  return refused;
}

/** Every timer on the device, with pause, adjust, restart and dismiss; `onEmpty` when the last goes, `onOpen` when a row (not its buttons) is tapped. */
export function AllTimers({
  onEmpty,
  onOpen,
  wrap = false,
}: {
  onEmpty: () => void;
  onOpen?: (timer: Timer) => void;
  /** Its rows' buttons wrap under the name, where the list is too narrow for both. */
  wrap?: boolean;
}) {
  const intl = useIntl();
  const timers = sortTimers(useTimerStore((state) => state.timers));
  const refused = useNotificationsRefused();

  // An event, so a caller's new function each render doesn't re-run the effect and close twice.
  const empty = useEffectEvent(onEmpty);

  useEffect(() => {
    if (timers.length === 0) empty();
  }, [timers.length]);

  return (
    <>
      {timers.map((timer, index) => (
        <TimerRow key={timer.id} first={index === 0} timer={timer} wrap={wrap} onOpen={onOpen} />
      ))}
      {refused ? (
        <Text className="text-muted border-separator border-t px-4 py-2.5 text-[13px]">
          {intl.formatMessage({ id: "recipes.cookMode.notificationsOff" })}
        </Text>
      ) : null}
    </>
  );
}

/** The scrim under an open timer pill: a tap anywhere else closes the list. */
export function TimerScrim({ onClose }: { onClose: () => void }) {
  const intl = useIntl();

  return (
    <Animated.View
      className="absolute inset-0"
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
    >
      <Pressable
        accessibilityLabel={intl.formatMessage({ id: "common.actions.close" })}
        className="flex-1 bg-black/10"
        testID="timer-list-scrim"
        onPress={() => {
          lightImpact();
          onClose();
        }}
      />
    </Animated.View>
  );
}

/** Every timer on a glass list across the bottom, `left` and `width` from the screen's left, over
 * a scrim that closes it: cook mode's, opened from the side bar's badge. */
export function GlassTimerList({
  left,
  width,
  bottom,
  onClose,
}: {
  left: number;
  width: number;
  bottom: number;
  onClose: () => void;
}) {
  const intl = useIntl();
  const { timerButtonsWrap } = useWindowLayout();

  return (
    <>
      <TimerScrim onClose={onClose} />
      <Animated.View
        accessibilityLabel={intl.formatMessage({ id: "recipes.cookMode.timers" })}
        className="absolute py-1"
        entering={FadeIn.duration(150)}
        exiting={FadeOut.duration(150)}
        style={{ left, width, bottom }}
        testID="timer-list"
      >
        <GlassSurface radius={LIST_RADIUS} />
        <AllTimers wrap={timerButtonsWrap} onEmpty={onClose} />
      </Animated.View>
    </>
  );
}
