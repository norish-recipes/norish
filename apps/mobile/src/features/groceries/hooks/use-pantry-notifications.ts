import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";
import { useNotificationAnswers, usePantryPermission } from "@/lib/notification-permission";
import { endPantryNotifications, syncPantryNotifications } from "@/lib/pantry-notifications";
import { PANTRY_REMINDERS, supportsPantryReminders } from "@/lib/preferences/pantry-reminders";
import { useIntl } from "react-intl";

import { usePantryDateSaved, usePantryQuery } from "@norish/shared-react/groceries";
import { useDevicePreference, useHousehold, useToday } from "@norish/shared-react/reader";
import { hasDatedStock } from "@norish/shared/lib/pantry-notifications";

/** Mounted only in the signed-in shell, alongside the Pantry subscription. */
export function usePantryNotifications() {
  const { household } = useHousehold();
  const id = household?.id;
  const { items, isRead, isFetching } = usePantryQuery();
  const [hidden, , preferencesRead] = useDevicePreference("hiddenItems");
  const enabled = supportsPantryReminders && preferencesRead && !hidden.includes(PANTRY_REMINDERS);
  const intl = useIntl();
  const today = useToday();
  const answered = useNotificationAnswers();
  const dated = isRead && !isFetching ? hasDatedStock(items, today) : undefined;

  const onSave = usePantryPermission(id, enabled, dated);

  usePantryDateSaved(onSave);

  const sync = useEffectEvent(() => {
    if (!supportsPantryReminders || !preferencesRead || !id) return;
    if (!enabled) void syncPantryNotifications(null);
    else if (isRead) void syncPantryNotifications({ household: id, entries: items, intl });
  });

  useEffect(() => sync(), [enabled, preferencesRead, id, items, isRead, intl, answered, today]);

  useEffect(() => {
    if (!supportsPantryReminders || !id) return;

    return () => {
      void endPantryNotifications();
    };
  }, [id]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });

    return () => subscription.remove();
  }, []);
}
