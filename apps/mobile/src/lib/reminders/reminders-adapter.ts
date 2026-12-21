import type { SyncReminder } from "./reconcile";

export type ReminderList = { id: string; title: string };

/** Loaded on first use: the native module is only needed once Reminders sync is in play. */
const loadCalendar = () => import("expo-calendar");

/** Reminders is an Apple app; Expo inlines `EXPO_OS` at build time. */
export const remindersSupported = process.env.EXPO_OS === "ios";

export async function ensureRemindersPermission(): Promise<boolean> {
  const Calendar = await loadCalendar();

  if (!remindersSupported) return false;

  const current = await Calendar.getRemindersPermissions();

  if (current.granted) return true;
  if (!current.canAskAgain) return false;

  const requested = await Calendar.requestRemindersPermissions();

  return requested.granted;
}

export async function getWritableReminderLists(): Promise<ReminderList[]> {
  const Calendar = await loadCalendar();
  const calendars = await Calendar.getCalendars(Calendar.EntityTypes.REMINDER);

  return calendars
    .filter((calendar) => calendar.allowsModifications)
    .map((calendar) => ({ id: calendar.id, title: calendar.title }));
}

export async function createReminderList(title: string): Promise<ReminderList> {
  const Calendar = await loadCalendar();
  const defaultSource = Calendar.getSourcesSync().find((source) => source.type === "local");
  const existingDefault = (await Calendar.getCalendars(Calendar.EntityTypes.REMINDER))[0];
  const sourceId = existingDefault?.source?.id ?? defaultSource?.id;
  const created = await Calendar.createCalendar({
    title,
    entityType: Calendar.EntityTypes.REMINDER,
    sourceId,
    source: existingDefault?.source ?? defaultSource,
  });

  return { id: created.id, title: created.title };
}

export async function listReminders(listId: string): Promise<SyncReminder[]> {
  const Calendar = await loadCalendar();
  const calendar = await Calendar.ExpoCalendar.get(listId);
  const reminders = await calendar.listReminders();

  return reminders
    .filter((reminder): reminder is typeof reminder & { id: string } => Boolean(reminder.id))
    .map((reminder) => ({
      id: reminder.id,
      title: reminder.title ?? "",
      completed: reminder.completed === true,
    }));
}

export async function createReminder(
  listId: string,
  title: string,
  completed: boolean
): Promise<string> {
  const Calendar = await loadCalendar();
  const calendar = await Calendar.ExpoCalendar.get(listId);
  const reminder = await calendar.createReminder({
    title,
    completed,
    ...(completed ? { completionDate: new Date() } : {}),
  });

  return reminder.id as string;
}

export async function updateReminder(
  reminderId: string,
  changes: { title?: string; completed?: boolean }
): Promise<void> {
  const Calendar = await loadCalendar();
  const reminder = await Calendar.ExpoCalendarReminder.get(reminderId);

  await reminder.update({
    ...(changes.title !== undefined ? { title: changes.title } : {}),
    ...(changes.completed !== undefined
      ? { completed: changes.completed, completionDate: changes.completed ? new Date() : undefined }
      : {}),
  });
}

export async function deleteReminder(reminderId: string): Promise<void> {
  const Calendar = await loadCalendar();
  const reminder = await Calendar.ExpoCalendarReminder.get(reminderId);

  await reminder.delete();
}
