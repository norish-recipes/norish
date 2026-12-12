// What the recipe page's tabs swipe through, for `vi.mock("react-native-gesture-handler")` and
// `vi.mock("react-native-worklets")`: the pans do nothing and a worklet runs at once.
import type { ReactNode } from "react";

export const GestureDetector = ({ children }: { children?: ReactNode }) => children;
export const usePanGesture = (config: object) => config;
export const scheduleOnRN = <A extends unknown[]>(run: (...args: A) => void, ...args: A) =>
  run(...args);
export const scheduleOnUI = scheduleOnRN;
