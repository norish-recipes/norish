import type { RefObject } from "react";
import { useEffect, useEffectEvent, useState } from "react";

import { isLineEdited } from "@norish/shared/lib/grocery-lines";

/** Submits the line being written; null while none is. A press on the sheet's Add leaves the
 * keyboard's field focused, so Add submits it first. */
export type OpenDraft = RefObject<(() => void) | null>;

/** A line's text while it is written: its edit is made as the field is left or its row goes. */
export function useLineDraft(
  startText: string,
  openDraftRef: OpenDraft,
  onEdit: (text: string) => void
) {
  const [draft, setDraft] = useState<string | null>(null);
  const isOpen = draft !== null;
  const submit = () => {
    if (isLineEdited(draft, startText)) onEdit(draft);
    setDraft(null);
  };
  const submitLatest = useEffectEvent(submit);

  useEffect(() => {
    if (!isOpen) return;
    const own = () => submitLatest();

    openDraftRef.current = own;

    return () => {
      if (openDraftRef.current === own) openDraftRef.current = null;
      submitLatest();
    };
  }, [isOpen, openDraftRef]);

  return { draft, setDraft, submit };
}
