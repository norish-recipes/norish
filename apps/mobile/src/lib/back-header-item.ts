import type { HeaderItem } from "./header-item";

/** Back as a header button in every state: the stack's own shows only above another screen of it,
 * and a page opened from a link or a copy can be its stack's first. */
export const backHeaderItem = (identifier: string, onPress: () => void): HeaderItem => ({
  type: "button",
  label: "",
  icon: { type: "sfSymbol", name: "chevron.left" },
  identifier,
  onPress,
});
