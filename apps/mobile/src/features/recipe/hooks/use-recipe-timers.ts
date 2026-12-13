import { useEffect, useEffectEvent } from "react";
import { useForeground } from "@/hooks/use-foreground";
import { successNotification } from "@/lib/haptics";
import { useNotificationAnswers } from "@/lib/notification-permission";
import { syncTimers } from "@/lib/timer-notifications";
import * as Notifications from "expo-notifications";
import { useIntl } from "react-intl";

import { useTimersEnabledQuery } from "@norish/shared-react/config";
import { timerEndsAt, useTimerStore, useTimerTicker } from "@norish/shared-react/recipes/timers";

// A timer's notification shows over the app too, with its sound: the app has no ring of its own.
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
});

/** Keeps one pending notification per running timer and the Live Activity in step with every change. */
function useTimerNotifications() {
  const intl = useIntl();
  // A tick moves neither a running timer's end nor a stopped one's time; start, pause, reset, adjust and finish do.
  const shape = useTimerStore((state) =>
    state.timers
      .map((timer) => `${timer.id}:${timer.status}:${timerEndsAt(timer) ?? timer.remainingMs}`)
      .join("|")
  );
  const answered = useNotificationAnswers();
  const body = intl.formatMessage({ id: "common.timer.notification_body" });
  const paused = intl.formatMessage({ id: "common.timer.paused" });
  const done = intl.formatMessage({ id: "common.timer.done" });
  const strings = {
    body,
    paused,
    done,
    more: (count: number) => intl.formatMessage({ id: "common.timer.more" }, { count }),
  };

  const sync = () => void syncTimers(strings);
  const syncOnChange = useEffectEvent(sync);

  useEffect(() => syncOnChange(), [shape, answered, body, paused, done]);

  // A grant in Settings arrives with no event, so a return to the foreground syncs again.
  useForeground(sync);
}

/** The device's Recipe Timers, mounted once while signed in: ticking and notifying. */
export function useRecipeTimers() {
  const { timersEnabled } = useTimersEnabledQuery();
  const clearAll = useTimerStore((state) => state.clearAll);
  const hasTimers = useTimerStore((state) => state.timers.length > 0);

  useTimerTicker(successNotification);
  useTimerNotifications();

  // Hidden timers start nothing, and the ones running when they were hidden stop, as on web.
  useEffect(() => {
    if (!timersEnabled && hasTimers) clearAll();
  }, [timersEnabled, hasTimers, clearAll]);
}
