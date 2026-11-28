import { useText } from "@/lib/i18n/use-text";

import type { HeaderItem } from "./header-item";

/** Back as a header button in every state: the stack's own shows only above another screen of it,
 * and a page opened from a link or a copy can be its stack's first. */
export function useBackHeaderItem(identifier: string, onPress: () => void): HeaderItem {
  const text = useText();

  return {
    type: "button",
    label: text("common.actions.back"),
    icon: { type: "sfSymbol", name: "chevron.left" },
    identifier,
    onPress,
  };
}
