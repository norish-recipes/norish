import { useEffect, useRef, useState } from "react";

import type { RandomPlanned } from "./use-slot-planning";

/** How long the planned toast stays, and stays again once its servings popover shuts. */
export const PLANNED_TOAST_MS = 8000;

/** The planned toast's servings popover: one save as it closes, or as the toast goes while open. */
export function usePlannedServings(planned: RandomPlanned) {
  const [servings, setServings] = useState(planned.servings);
  const [isOpen, setIsOpen] = useState(false);
  const chosen = useRef(planned.servings);

  useEffect(() => {
    if (!isOpen) return;

    return () => planned.setServings(chosen.current);
  }, [isOpen, planned]);

  return {
    servings,
    isOpen,
    setIsOpen,
    changeServings: (next: number) => {
      chosen.current = next;
      setServings(next);
    },
  };
}
