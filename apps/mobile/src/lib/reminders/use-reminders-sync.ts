import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { groceryToReminderText } from "@/lib/reminders/grocery-text";
import { reconcile } from "@/lib/reminders/reconcile";
import {
  createReminder,
  deleteReminder,
  ensureRemindersPermission,
  listReminders,
  remindersSupported,
  updateReminder,
} from "@/lib/reminders/reminders-adapter";
import {
  getRemindersSyncState,
  setRemindersSyncLinks,
  useRemindersSyncState,
} from "@/lib/reminders/sync-store";
import { useIntl } from "react-intl";

import { useUnitsQuery } from "@norish/shared-react/config";
import { useGroceriesMutations, useGroceriesQuery } from "@norish/shared-react/groceries";
import { parseGroceryLine } from "@norish/shared/lib/ingredient-line";
import { formatUnit } from "@norish/shared/lib/unit-localization";

/** Coalesce bursts of grocery changes into one sync. */
const DEBOUNCE_MS = 1_500;

type Latest = Pick<ReturnType<typeof useGroceriesQuery>, "groceries"> &
  Pick<
    ReturnType<typeof useGroceriesMutations>,
    | "createGroceriesFromData"
    | "toggleGroceries"
    | "toggleRecurringGrocery"
    | "updateGrocery"
    | "deleteGroceries"
    | "deleteRecurringGrocery"
  > & { loaded: boolean; locale: string; units: ReturnType<typeof useUnitsQuery>["units"] };

const state = { running: false, rerun: false };

async function runSync(latestRef: { current: Latest }): Promise<void> {
  const { enabled: isEnabled, calendarId: listId, links } = getRemindersSyncState();

  if (!remindersSupported || !isEnabled || !listId) return;

  if (state.running) {
    state.rerun = true;

    return;
  }

  state.running = true;

  try {
    if (!(await ensureRemindersPermission())) return;

    const current = latestRef.current;

    // Never reconcile against a list that has not loaded: an empty cache would
    // read as "every grocery was deleted".
    if (!current.loaded) return;

    const byId = new Map(current.groceries.map((grocery) => [grocery.id, grocery]));
    const reminders = await listReminders(listId);

    const plan = reconcile({
      groceries: current.groceries.map((grocery) => ({
        id: grocery.id,
        text: groceryToReminderText(grocery, (unit, amount) =>
          formatUnit(unit, current.locale, current.units, amount, "abbreviated")
        ),
        isDone: grocery.isDone,
      })),
      reminders,
      links,
    });

    const nextLinks = [...plan.links];

    for (const op of plan.reminderOps) {
      if (op.type === "create") {
        const reminderId = await createReminder(listId, op.title, op.completed);

        nextLinks.push({
          groceryId: op.groceryId,
          reminderId,
          text: op.title,
          isDone: op.completed,
        });
      } else if (op.type === "update") {
        await updateReminder(op.reminderId, { title: op.title, completed: op.completed });
      } else {
        await deleteReminder(op.reminderId);
      }
    }

    for (const op of plan.groceryOps) {
      if (op.type === "create") {
        const parsed = parseGroceryLine(op.text, current.units);
        const [groceryId] = await current.createGroceriesFromData([
          {
            name: parsed?.name || op.text,
            amount: parsed?.amount ?? null,
            unit: parsed?.unit ?? null,
            isDone: op.isDone,
          },
        ]);

        if (groceryId) {
          nextLinks.push({
            groceryId,
            reminderId: op.reminderId,
            text: op.text,
            isDone: op.isDone,
          });
        }
      } else if (op.type === "update") {
        current.updateGrocery(op.groceryId, op.text);
      } else if (op.type === "toggle") {
        const grocery = byId.get(op.groceryId);

        if (grocery?.recurringGroceryId) {
          current.toggleRecurringGrocery(grocery.recurringGroceryId, grocery.id, op.isDone);
        } else {
          current.toggleGroceries([op.groceryId], op.isDone);
        }
      } else {
        const grocery = byId.get(op.groceryId);

        if (grocery?.recurringGroceryId) {
          current.deleteRecurringGrocery(grocery.recurringGroceryId);
        } else {
          current.deleteGroceries([op.groceryId]);
        }
      }
    }

    setRemindersSyncLinks(nextLinks);
  } catch {
    // Reminders access can fail transiently (list removed, permission revoked);
    // the next foreground or list change retries.
  } finally {
    state.running = false;

    if (state.rerun) {
      state.rerun = false;
      setTimeout(() => void runSync(latestRef), DEBOUNCE_MS);
    }
  }
}

/**
 * Keeps the grocery list and the chosen Apple Reminders list in step (iOS only).
 * Runs when the app returns to the foreground and shortly after the grocery
 * list changes. Mount once inside the groceries provider.
 */
export function useRemindersSync() {
  const { groceries, isLoading, isRead } = useGroceriesQuery();
  const {
    createGroceriesFromData,
    toggleGroceries,
    toggleRecurringGrocery,
    updateGrocery,
    deleteGroceries,
    deleteRecurringGrocery,
  } = useGroceriesMutations();
  const { units } = useUnitsQuery();
  const { locale } = useIntl();
  const { enabled, calendarId } = useRemindersSyncState();
  // An empty list is only known to be empty once a read has landed.
  const loaded = isRead && !isLoading;

  const latestRef = useRef({
    groceries,
    loaded,
    locale,
    units,
    createGroceriesFromData,
    toggleGroceries,
    toggleRecurringGrocery,
    updateGrocery,
    deleteGroceries,
    deleteRecurringGrocery,
  });

  useEffect(() => {
    latestRef.current = {
      groceries,
      loaded,
      locale,
      units,
      createGroceriesFromData,
      toggleGroceries,
      toggleRecurringGrocery,
      updateGrocery,
      deleteGroceries,
      deleteRecurringGrocery,
    };
  });

  const sync = () => void runSync(latestRef);

  useEffect(() => {
    if (!enabled || !calendarId) return;

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });

    return () => subscription.remove();
  }, [enabled, calendarId]);

  useEffect(() => {
    if (!enabled || !calendarId || !loaded) return;

    const timer = setTimeout(() => sync(), DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [enabled, calendarId, loaded, groceries]);
}
