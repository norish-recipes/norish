import { useEffect, useState } from "react";
import { useForeground } from "@/hooks/use-foreground";
import { useCameraPermissions } from "expo-camera";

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

  return { state, fail: () => setFailed(true) } as const;
}
