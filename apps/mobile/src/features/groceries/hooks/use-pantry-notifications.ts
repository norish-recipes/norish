import { useEffect, useEffectEvent, useState } from "react";
import { useForeground } from "@/hooks/use-foreground";
import { useNotificationAnswers } from "@/lib/notification-permission";
import {
  clearPantryNotificationsExcept,
  syncPantryNotifications,
} from "@/lib/pantry-notifications";
import { supportsPantryReminders } from "@/lib/preferences/pantry-reminders";
import { useIntl } from "react-intl";

import { usePantryDateSaved, usePantryQuery } from "@norish/shared-react/groceries";
import { useDevicePreference, useHousehold, useToday } from "@norish/shared-react/reader";
import { hasDatedStock } from "@norish/shared/lib/pantry-notifications";

import { usePantryPermission } from "./use-pantry-permission";

/** The Pantry, unread until it is the current household's: a change of household leaves the former
 * one's list in the cache until the Offline Cache empties it. */
function useOwnPantry(household: string | undefined) {
  const { items, isRead, isFetching } = usePantryQuery();
  const [listOf, setListOf] = useState<string>();

  if (household && listOf !== household && (!isRead || !listOf)) setListOf(household);

  return { items, isFetching, isRead: isRead && listOf === household };
}

/** Mounted only in the signed-in shell, alongside the Pantry subscription. */
export function usePantryNotifications() {
  const { household } = useHousehold();
  const id = household?.id;
  const { items, isRead, isFetching } = useOwnPantry(id);
  const [reminded, , preferencesRead] = useDevicePreference("pantryExpiryReminders");
  const enabled = supportsPantryReminders && preferencesRead && reminded;
  const intl = useIntl();
  const today = useToday();
  const answered = useNotificationAnswers();
  const dated = isRead && !isFetching ? hasDatedStock(items, today) : undefined;

  const onSave = usePantryPermission(id, enabled, dated);

  usePantryDateSaved(onSave);

  const sync = () => {
    if (!supportsPantryReminders || !preferencesRead || !id) return;
    if (!enabled) void syncPantryNotifications(null);
    else if (isRead) void syncPantryNotifications({ household: id, entries: items, intl });
  };
  const syncOnChange = useEffectEvent(sync);

  useEffect(() => {
    if (supportsPantryReminders && id) void clearPantryNotificationsExcept(id);
  }, [id]);

  useEffect(
    () => syncOnChange(),
    [enabled, preferencesRead, id, items, isRead, intl, answered, today]
  );

  useForeground(sync);
}
