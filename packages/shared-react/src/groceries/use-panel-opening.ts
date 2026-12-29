import { useState } from "react";

import { useHousehold } from "../reader";

/** Which opening of a panel this is, to key its content by, and `reopen` for the next one. Another
 * household is another opening: nothing read, chosen or done without in the former counts there. */
export function usePanelOpening(): [opening: number, reopen: () => void] {
  const current = useHousehold().household?.id ?? null;
  const [household, setHousehold] = useState(current);
  const [opening, setOpening] = useState(0);
  const reopen = () => setOpening((prev) => prev + 1);

  if (current !== null && current !== household) {
    setHousehold(current);
    // The first one known is no change.
    if (household !== null) reopen();
  }

  return [opening, reopen];
}
