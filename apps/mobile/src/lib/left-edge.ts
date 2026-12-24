import { I18nManager } from "react-native";

/** The style side that is the left one: right-to-left swaps `left` for `right`. */
export const leftEdge = () =>
  I18nManager.isRTL && I18nManager.doLeftAndRightSwapInRTL ? "right" : "left";
