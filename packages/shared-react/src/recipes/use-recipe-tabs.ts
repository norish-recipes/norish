"use client";

import { useDevicePreference } from "../reader";
import { recipeTabs } from "./recipe-tabs";

/** `recipeTabs` over the reader's own Hidden Items. */
export function useRecipeTabs(options?: Parameters<typeof recipeTabs>[1]) {
  const [hiddenItems] = useDevicePreference("hiddenItems");

  return recipeTabs(hiddenItems, options);
}
