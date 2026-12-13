import { useEffect, useRef, useState } from "react";
import { askNotificationPermission } from "@/lib/notification-permission";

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
