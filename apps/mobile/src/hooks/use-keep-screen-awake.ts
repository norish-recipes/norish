import { useEffect, useId } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useIsFocused } from "expo-router";

/** Keeps the screen awake while `wanted` and the page is in front. */
export function useKeepScreenAwake(wanted: boolean): void {
  const focused = useIsFocused();
  // One tag per page: a recipe link stacks pages, and one's release must not cancel another's hold.
  const tagId = useId();

  useEffect(() => {
    if (!wanted || !focused) return;

    void activateKeepAwakeAsync(tagId);

    return () => void deactivateKeepAwake(tagId);
  }, [wanted, focused, tagId]);
}
