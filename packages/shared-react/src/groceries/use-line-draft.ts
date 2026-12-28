import type { RefObject } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { isLineEdited } from "@norish/shared/lib/grocery-lines";

/** Submits the line being written; null while none is. */
export type OpenLine = RefObject<(() => void) | null>;

/**
 * A line's text while it is written, starting from what the line shows: its edit goes to the line it
 * was opened on, once, as the field is left. With `openLineRef`, for an app where a press elsewhere
 * leaves the field focused, also before whatever else reads the choice, and as its row goes.
 */
export function useLineDraft(
  lineId: string,
  shown: string,
  onEdit: (lineId: string, text: string) => void,
  openLineRef?: OpenLine
) {
  const [opened, setOpened] = useState<{ lineId: string; start: string; text: string } | null>(
    null
  );
  // Known at once: a row may go, or its field be left, before a render has closed it.
  const openedRef = useRef(opened);
  const isOpen = opened !== null;
  const hold = (next: typeof opened) => {
    openedRef.current = next;
    setOpened(next);
  };
  const submit = () => {
    const written = openedRef.current;

    hold(null);
    if (written && isLineEdited(written.text, written.start)) onEdit(written.lineId, written.text);
  };
  const submitLatest = useEffectEvent(submit);

  useEffect(() => {
    if (!isOpen || !openLineRef) return;
    const own = () => submitLatest();

    openLineRef.current = own;

    return () => {
      if (openLineRef.current === own) openLineRef.current = null;
      submitLatest();
    };
  }, [isOpen, openLineRef]);

  return {
    /** Null while the line only shows. */
    draft: opened?.text ?? null,
    open: () => hold({ lineId, start: shown, text: shown }),
    write: (text: string) => hold({ lineId, start: shown, ...openedRef.current, text }),
    submit,
    cancel: () => hold(null),
  };
}
