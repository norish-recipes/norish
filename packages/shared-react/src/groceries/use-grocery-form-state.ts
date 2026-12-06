import { useCallback, useState } from "react";

import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";

type DetectedPattern = {
  pattern: RecurrencePattern;
  cleanText: string;
};

/** A grocery form's text and repeat; the text follows `initialName` until something is typed. */
export function useGroceryFormState(
  initialName = "",
  initialPattern: RecurrencePattern | null = null
) {
  const [typed, setTyped] = useState<string | null>(null);
  const [confirmedPattern, setConfirmedPattern] = useState(initialPattern);
  const itemName = typed ?? initialName;
  const setItemName = (text: string) => setTyped(text);

  const handleConfirmPattern = useCallback((detected: DetectedPattern | null) => {
    if (!detected) return;
    setConfirmedPattern(detected.pattern);
    setTyped(detected.cleanText);
  }, []);

  const handleRemovePattern = useCallback(() => {
    setConfirmedPattern(null);
  }, []);

  const reset = useCallback(() => {
    setTyped(null);
    setConfirmedPattern(null);
  }, []);

  return {
    itemName,
    setItemName,
    confirmedPattern,
    setConfirmedPattern,
    handleConfirmPattern,
    handleRemovePattern,
    reset,
  };
}
