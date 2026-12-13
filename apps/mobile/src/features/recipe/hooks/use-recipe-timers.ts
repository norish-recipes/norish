import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";
import { showGroceriesSection } from "@/lib/groceries-section";
import { successNotification } from "@/lib/haptics";
import { askNotificationPermission, useNotificationAnswers } from "@/lib/notification-permission";
import { isPantryReminder } from "@/lib/pantry-notifications";
import { cookModeRoute, TAB_ROUTES } from "@/lib/tab-routes";
import { syncTimers } from "@/lib/timer-notifications";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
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

export const askTimerNotifications = () => askNotificationPermission();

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

  const sync = useEffectEvent(() => void syncTimers(strings));

  useEffect(() => sync(), [shape, answered, body, paused, done]);

  // A grant in Settings arrives with no event, so a return to the foreground syncs again.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });

    return () => subscription.remove();
  }, []);
}

// The last tap opened: only the launch tap is replayed, so one id is all a repeat can be.
let lastOpened: string | null = null;

/** One listener handles the launch tap and its replay for timers and the Pantry. */
export function useTimerNotificationTaps() {
  const router = useRouter();

  useEffect(() => {
    const open = (response: Notifications.NotificationResponse) => {
      const { identifier, content } = response.notification.request;
      const recipeId = content.data?.recipeId;
      const step = content.data?.step;

      // The launch response is also replayed to the listener, so each tap opens once.
      if (
        identifier === lastOpened ||
        response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
      )
        return;
      if (isPantryReminder(identifier)) {
        lastOpened = identifier;
        showGroceriesSection("pantry");
        router.navigate(TAB_ROUTES.groceries.root);

        return;
      }
      if (!identifier.startsWith("timer:") || typeof recipeId !== "string") return;
      lastOpened = identifier;
      router.push(cookModeRoute(recipeId, typeof step === "number" ? step : 0), {
        withAnchor: true,
      });
    };
    const launch = Notifications.getLastNotificationResponse();

    if (launch) open(launch);

    const subscription = Notifications.addNotificationResponseReceivedListener(open);

    return () => subscription.remove();
  }, [router]);
}

/** The device's Recipe Timers, mounted once while signed in: ticking, notifying and opening. */
export function useRecipeTimers() {
  const { timersEnabled } = useTimersEnabledQuery();
  const clearAll = useTimerStore((state) => state.clearAll);
  const hasTimers = useTimerStore((state) => state.timers.length > 0);

  useTimerTicker(successNotification);
  useTimerNotifications();
  useTimerNotificationTaps();

  // Hidden timers start nothing, and the ones running when they were hidden stop, as on web.
  useEffect(() => {
    if (!timersEnabled && hasTimers) clearAll();
  }, [timersEnabled, hasTimers, clearAll]);
}
