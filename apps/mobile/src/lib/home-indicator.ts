import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The window's bottom safe area, which the tab bar sits over; live, as folding changes it. */
export function useHomeIndicator() {
  return useSafeAreaInsets().bottom;
}
