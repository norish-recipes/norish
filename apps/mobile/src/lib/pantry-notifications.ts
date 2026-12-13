import type { IntlShape } from "react-intl";
import * as Notifications from "expo-notifications";

import { createClientLogger } from "@norish/shared/lib/logger";
import { planPantryNotifications } from "@norish/shared/lib/pantry-notifications";

import { cancelNotifications } from "./cancel-notifications";
import { serialQueue } from "./serial-queue";

const log = createClientLogger("pantry-notifications");
const { run } = serialQueue((error) => log.warn({ error }, "Could not sync Pantry notifications"));

const PREFIX = "pantry-expiry:";

export const isPantryNotification = (id: string) => id.startsWith(PREFIX);

export function expiryMessage(intl: IntlShape, names: string[]) {
  const foods = intl.formatList(names, { type: "conjunction" });
  const sentence = intl.formatMessage(
    { id: "groceries.pantry.expiryTomorrow" },
    { foods, count: names.length }
  );
  const [first = ""] = sentence;

  return first.toLocaleUpperCase(intl.locale) + sentence.slice(first.length);
}

type Stock = {
  household: string;
  entries: Parameters<typeof planPantryNotifications>[0];
  intl: IntlShape;
};

export function syncPantryNotifications(stock: Stock | null) {
  return run(async () => {
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    const planned =
      stock && (await Notifications.getPermissionsAsync()).granted
        ? planPantryNotifications(stock.entries, Date.now(), stock.intl.locale).map(
            ({ at, names }) => ({
              identifier: `${PREFIX}${stock.household}@${at}`,
              content: {
                title: stock.intl.formatMessage({ id: "groceries.page.pantry" }),
                body: expiryMessage(stock.intl, names),
              },
              trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at } as const,
            })
          )
        : [];
    const missing = new Map(planned.map((request) => [request.identifier, request]));

    for (const { identifier, content } of pending) {
      if (!isPantryNotification(identifier)) continue;
      const wanted = missing.get(identifier);

      if (
        wanted &&
        wanted.content.title === content.title &&
        wanted.content.body === content.body
      ) {
        missing.delete(identifier);
      } else {
        await Notifications.cancelScheduledNotificationAsync(identifier);
      }
    }
    for (const request of missing.values()) await Notifications.scheduleNotificationAsync(request);
  });
}

/** Clear former households even when the new Pantry cannot be read. Sign-out keeps none. */
export function clearPantryNotificationsExcept(household?: string) {
  return run(() => cancelNotifications(PREFIX, household && `${PREFIX}${household}@`));
}
