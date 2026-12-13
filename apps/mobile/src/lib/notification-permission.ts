import * as Notifications from "expo-notifications";

import { createClientLogger } from "@norish/shared/lib/logger";

import { createMark } from "./mark";
import { serialQueue } from "./serial-queue";

const log = createClientLogger("notifications");
const answers = createMark(0);

export const useNotificationAnswers = answers.use;

// A timer and the Pantry can both be ready to ask before iOS has answered either.
const { run } = serialQueue((error) =>
  log.warn({ error }, "Could not ask for notification permission")
);

/** Asks for notification permission once the system may be asked; a refusal stops nothing else. */
export function askNotificationPermission(stillWanted: () => boolean = () => true) {
  return run(async () => {
    const current = await Notifications.getPermissionsAsync();

    if (current.granted || !current.canAskAgain || !stillWanted()) return;
    await Notifications.requestPermissionsAsync();
    answers.update((count) => count + 1);
  });
}
