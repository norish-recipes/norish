import { useEffect, useEffectEvent, useState } from "react";
import { AccessibilityInfo } from "react-native";

import type { usePantryToAdd } from "@norish/shared-react/groceries";

import type { Phrase } from "../utils/spoken-phrases";

/** Tells VoiceOver what a talk brought, never over the speaker: once it is `settled`, ended and
 * all read. Returns what turns that on, as a talk ends or a phrase is tried again, and off. */
export function useTalkTold(
  list: Pick<ReturnType<typeof usePantryToAdd>, "latestRows">,
  phrases: readonly Phrase[],
  settled: boolean,
  /** How many of the talk's rows are on the list, and whether a part could not be read. */
  heardWords: (count: number, failed: boolean) => string
) {
  const [telling, setTelling] = useState(false);
  const tell = useEffectEvent(() => {
    const count = list
      .latestRows()
      .filter((row) => phrases.some((phrase) => phrase.group === row.group)).length;
    const failed = phrases.some((phrase) => phrase.state === "failed");

    setTelling(false);
    AccessibilityInfo.announceForAccessibility(heardWords(count, failed));
  });

  useEffect(() => {
    if (telling && settled) tell();
  }, [telling, settled]);

  return setTelling;
}
