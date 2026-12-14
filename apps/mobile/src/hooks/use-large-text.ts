import { useWindowDimensions } from "react-native";

/** Past iOS's largest non-accessibility text size, where a row's controls go under its text. */
const LARGE_TEXT = 1.4;

/** Whether text is at an accessibility size: what sits side by side stacks. */
export const useLargeText = () => useWindowDimensions().fontScale > LARGE_TEXT;
