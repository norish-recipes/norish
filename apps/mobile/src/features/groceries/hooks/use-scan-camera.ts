import type { CameraMountError } from "expo-camera";
import { useEffect, useState } from "react";
import { useForeground } from "@/hooks/use-foreground";
import { useCameraPermissions } from "expo-camera";

/** What expo-camera reports after restarting a session iOS reset: the camera is recovering. */
const SESSION_RESET = "Camera session was reset";

/** The scanner's camera: checking, being asked for, refused, failed to start, or granted. It asks
 * as the scanner opens, and reads again and retries on coming back to the screen or the app. */
export function useScanCamera(focused: boolean) {
  const [permission, ask, read] = useCameraPermissions();
  const [failed, setFailed] = useState(false);

  useForeground(() => {
    setFailed(false);
    void read();
  });
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) void ask();
  }, [permission, ask]);

  if (failed && !focused) setFailed(false);
  const state = !permission
    ? "checking"
    : permission.granted
      ? failed
        ? "failed"
        : "granted"
      : permission.canAskAgain
        ? "asking"
        : "refused";

  const fail = ({ message }: CameraMountError) => {
    if (message !== SESSION_RESET) setFailed(true);
  };

  return { state, fail } as const;
}
