import { useRemindersSync } from "@/lib/reminders/use-reminders-sync";

/** Mounts the Apple Reminders sync for the signed-in shell. Renders nothing. */
export function RemindersSyncRunner() {
  useRemindersSync();

  return null;
}
