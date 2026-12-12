import { useState } from "react";

/** How many of a recipe's cookbooks its row names before "+N more". */
const SHOWN_COOKBOOKS = 3;

/** The cookbooks the row names now, and how many "+N more" still holds back. */
export function useShownCookbooks<T>(cookbooks: readonly T[]) {
  const [opened, setOpened] = useState(false);
  const shown = opened ? cookbooks : cookbooks.slice(0, SHOWN_COOKBOOKS);

  return { shown, more: cookbooks.length - shown.length, showAll: () => setOpened(true) };
}
