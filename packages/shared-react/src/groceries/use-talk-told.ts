import { useEffect, useEffectEvent, useRef } from "react";

import type { Phrase } from "./spoken-phrases";
import type { usePantryToAdd } from "./use-pantry-to-add";

type Next = "tell" | "saved" | null;

/** What follows once a talk is `settled`, ended and all read: `tell` a screen reader what it
 * brought, never over the speaker, or after a Save (`saved`) only where the rest brought more. */
export function useTalkTold(
  list: Pick<ReturnType<typeof usePantryToAdd>, "latestRows">,
  phrases: readonly Phrase[],
  settled: boolean,
  /** How many of the talk's rows are on the list, and whether a part could not be read. */
  tell: (count: number, failed: boolean) => void,
  /** The rest of a saved talk brought nothing, and the list is empty. */
  onNothingLeft: () => void
) {
  const nextRef = useRef<Next>(null);
  const settle = useEffectEvent(() => {
    const next = nextRef.current;

    if (next === null || !settled) return;
    const rows = list.latestRows();
    const count = rows.filter((row) => phrases.some(({ group }) => group === row.group)).length;
    const failed = phrases.some((phrase) => phrase.state === "failed");

    nextRef.current = null;
    if (next === "saved" && rows.length === 0 && !failed) return onNothingLeft();
    tell(count, failed);
  });

  // At each render, as the talk may be settled before what follows is set.
  useEffect(() => void settle());

  return (next: Next | ((now: Next) => Next)) => {
    nextRef.current = typeof next === "function" ? next(nextRef.current) : next;
  };
}
