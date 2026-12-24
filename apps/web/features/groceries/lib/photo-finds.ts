import type { FocusEvent, PointerEvent } from "react";

/** The id of a find's row, which its box brings into view. */
export const findRowId = (row: string) => `pantry-find-${row}`;

/** Lights a find, from its box or its row, as a keyboard's focus or a mouse comes to it. A press
 * focuses too, and lights it by itself. */
export const lightedBy = (onFocus: () => void, onHover: () => void) => ({
  onFocus: ({ target }: FocusEvent) => {
    if (target.matches(":focus-visible")) onFocus();
  },
  onPointerEnter: ({ pointerType }: PointerEvent) => {
    if (pointerType === "mouse") onHover();
  },
});
