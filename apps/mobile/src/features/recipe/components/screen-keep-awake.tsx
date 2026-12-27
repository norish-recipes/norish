import { useKeepScreenAwake } from "@/hooks/use-keep-screen-awake";

import { useRecipePageStore } from "@norish/shared-react/recipes";

/** Keeps the screen awake while the reader asked for it and the page is in front; mounted once. */
export function ScreenKeepAwake() {
  useKeepScreenAwake(useRecipePageStore((state) => state.wakeLock !== "off"));

  return null;
}
