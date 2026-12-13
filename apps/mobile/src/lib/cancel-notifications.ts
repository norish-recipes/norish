import * as Notifications from "expo-notifications";

/** Cancels the scheduled and delivered notifications whose identifier starts with `prefix`, sparing
 * those that start with `keep`. */
export async function cancelNotifications(prefix: string, keep?: string): Promise<void> {
  const goes = (identifier: string) =>
    identifier.startsWith(prefix) && !(keep && identifier.startsWith(keep));
  const [scheduled, presented] = await Promise.all([
    Notifications.getAllScheduledNotificationsAsync(),
    Notifications.getPresentedNotificationsAsync(),
  ]);

  await Promise.all([
    ...scheduled
      .filter(({ identifier }) => goes(identifier))
      .map(({ identifier }) => Notifications.cancelScheduledNotificationAsync(identifier)),
    ...presented
      .filter(({ request }) => goes(request.identifier))
      .map(({ request }) => Notifications.dismissNotificationAsync(request.identifier)),
  ]);
}
