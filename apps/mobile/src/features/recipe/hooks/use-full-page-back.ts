import { useEffect } from "react";
import { useIsFocused, useNavigation } from "expo-router";

/** Whether a swipe anywhere on the focused page goes back, or only one from the screen's edge. The page
 * can be its stack's first, so the stacks around it, whose screen then leaves, are told too. */
export function useFullPageBack(allowed: boolean) {
  const navigation = useNavigation();
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused || allowed) return;
    const tell = (fullScreenGestureEnabled: boolean | undefined) => {
      for (let at = navigation; at; at = at.getParent()) {
        if (at.getState()?.type === "stack") at.setOptions({ fullScreenGestureEnabled });
      }
    };

    tell(false);

    // Left unset it is iOS's own: on since iOS 26.
    return () => tell(undefined);
  }, [allowed, focused, navigation]);
}
