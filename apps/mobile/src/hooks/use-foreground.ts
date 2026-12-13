import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";

/** Runs `onForeground` each time the app comes to the foreground. */
export function useForeground(onForeground: () => void) {
  const run = useEffectEvent(onForeground);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });

    return () => subscription.remove();
  }, []);
}
