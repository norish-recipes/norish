import { useEffect, useEffectEvent, useState } from "react";
import { AccessibilityInfo } from "react-native";

import type { usePantryToAdd } from "@norish/shared-react/groceries";

import type { Phrase } from "../utils/spoken-phrases";

/** What follows once a talk is `settled`, ended and all read: `tell` VoiceOver what it brought,
 * never over the speaker, or after a Save (`saved`) only where the rest brought more. */
export function useTalkTold(
  list: Pick<ReturnType<typeof usePantryToAdd>, "latestRows">,
  phrases: readonly Phrase[],
  settled: boolean,
  /** How many of the talk's rows are on the list, and whether a part could not be read. */
  heardWords: (count: number, failed: boolean) => string,
  /** The rest of a saved talk brought nothing, and the list is empty. */
  onNothingLeft: () => void
) {
  const [next, setNext] = useState<"tell" | "saved" | null>(null);
  const settle = useEffectEvent(() => {
    const rows = list.latestRows();
    const count = rows.filter((row) => phrases.some(({ group }) => group === row.group)).length;
    const failed = phrases.some((phrase) => phrase.state === "failed");

    setNext(null);
    if (next === "saved" && rows.length === 0 && !failed) return onNothingLeft();
    AccessibilityInfo.announceForAccessibility(heardWords(count, failed));
  });

  useEffect(() => {
    if (next !== null && settled) settle();
  }, [next, settled]);

  return setNext;
}
