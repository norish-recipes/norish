import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";

import { isPantryNotification } from "./pantry-notifications";
import { redirectLink } from "./redirect-link";
import { cookModeRoute, TAB_ROUTES } from "./tab-routes";
import { isTimerNotification } from "./timer-notifications";

// The last tap opened: only the launch tap is replayed, so one id is all a repeat can be.
let lastOpened: string | null = null;

/** A tapped notification opens its page, from a cold start too: a timer's cook mode on its step, an
 * expiry's Pantry. */
export function useNotificationTaps() {
  const router = useRouter();

  useEffect(() => {
    const open = (response: Notifications.NotificationResponse, initial: boolean) => {
      const { identifier, content } = response.notification.request;

      // The launch response is also replayed to the listener, so each tap opens once.
      if (
        identifier === lastOpened ||
        response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
      )
        return;
      if (isPantryNotification(identifier)) {
        lastOpened = identifier;
        // As the Pantry's link opens: an open sheet leaves first, and Groceries shows the Pantry.
        void redirectLink({ path: "/groceries/pantry", initial }).then(() =>
          router.navigate(TAB_ROUTES.groceries.root)
        );
      } else if (isTimerNotification(identifier)) {
        const { recipeId, step } = content.data ?? {};

        if (typeof recipeId !== "string") return;
        lastOpened = identifier;
        router.push(cookModeRoute(recipeId, typeof step === "number" ? step : 0), {
          withAnchor: true,
        });
      }
    };
    const launch = Notifications.getLastNotificationResponse();

    if (launch) open(launch, true);

    const subscription = Notifications.addNotificationResponseReceivedListener((response) =>
      open(response, false)
    );

    return () => subscription.remove();
  }, [router]);
}
