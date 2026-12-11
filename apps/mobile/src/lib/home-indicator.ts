import { useWindowInsets } from "@/lib/window-layout";

/** The window's bottom safe area, which the tab bar sits over; live, as folding changes it. */
export function useHomeIndicator() {
  return useWindowInsets().bottom;
}
