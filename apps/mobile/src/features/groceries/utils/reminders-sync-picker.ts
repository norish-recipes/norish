import type { IntlShape } from "react-intl";
import { ActionSheetIOS, Alert } from "react-native";
import {
  createReminderList,
  ensureRemindersPermission,
  getWritableReminderLists,
  remindersSupported,
} from "@/lib/reminders/reminders-adapter";
import {
  disableRemindersSync,
  enableRemindersSync,
  getRemindersSyncState,
} from "@/lib/reminders/sync-store";

const NEW_LIST_TITLE = "Norish Groceries";

/** Lets the user pick the Reminders list to sync with, create one, or stop syncing. */
export async function presentRemindersSyncPicker(intl: IntlShape): Promise<void> {
  if (!remindersSupported) return;

  const text = (id: string, values?: Record<string, string>) =>
    intl.formatMessage({ id: `groceries.mobile.reminders.${id}` }, values);
  const current = getRemindersSyncState();

  try {
    if (!(await ensureRemindersPermission())) {
      Alert.alert(text("accessTitle"), text("accessBody"));

      return;
    }

    const lists = await getWritableReminderLists();
    const options = [
      ...lists.map((list) => (list.id === current.calendarId ? `${list.title} ✓` : list.title)),
      text("newList", { name: NEW_LIST_TITLE }),
      ...(current.enabled ? [text("stop")] : []),
      text("cancel"),
    ];
    const createIndex = lists.length;
    const stopIndex = current.enabled ? lists.length + 1 : -1;
    const cancelButtonIndex = options.length - 1;

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: text("pickerTitle"),
        message: text("pickerMessage"),
        options,
        cancelButtonIndex,
        destructiveButtonIndex: stopIndex >= 0 ? stopIndex : undefined,
      },
      (index) => {
        if (index === cancelButtonIndex) return;

        if (index === stopIndex) {
          disableRemindersSync();
        } else if (index === createIndex) {
          void createReminderList(NEW_LIST_TITLE)
            .then(enableRemindersSync)
            .catch(() => Alert.alert(text("errorTitle"), text("errorBody")));
        } else if (lists[index]) {
          enableRemindersSync(lists[index]);
        }
      }
    );
  } catch {
    Alert.alert(text("errorTitle"), text("errorBody"));
  }
}
