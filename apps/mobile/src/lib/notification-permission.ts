import { useEffect, useRef, useState } from "react";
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

export function askNotificationPermission(stillWanted: () => boolean = () => true) {
  return run(async () => {
    const current = await Notifications.getPermissionsAsync();

    if (
      current.granted ||
      !current.canAskAgain ||
      current.status !== "undetermined" ||
      !stillWanted()
    )
      return;
    await Notifications.requestPermissionsAsync();
    answers.update((count) => count + 1);
  });
}

/** A local save counts even when the date entered is already past. */
export function usePantryPermission(
  household: string | undefined,
  enabled: boolean,
  dated: boolean | undefined
) {
  const [savedFor, setSavedFor] = useState<string>();
  const launchRef = useRef<{ household: string; dated: boolean } | null>(null);

  useEffect(() => {
    if (!enabled || !household) return;
    if (dated !== undefined && launchRef.current?.household !== household) {
      launchRef.current = { household, dated };
    }
    if (
      savedFor !== household &&
      !(launchRef.current?.household === household && launchRef.current.dated)
    )
      return;
    let active = true;

    void askNotificationPermission(() => active);

    return () => {
      active = false;
    };
  }, [enabled, household, dated, savedFor]);

  return () => {
    if (enabled) setSavedFor(household);
  };
}
