"use client";

import { recipeTabs } from "./recipe-tabs";
import { useDevicePreference } from "./use-device-preference";

/** `recipeTabs` over the reader's own Hidden Items. */
export function useRecipeTabs(options?: Parameters<typeof recipeTabs>[1]) {
  const [hiddenItems] = useDevicePreference("hiddenItems");

  return recipeTabs(hiddenItems, options);
}
