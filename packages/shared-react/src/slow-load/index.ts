import { useEffect, useState } from "react";

/** How long a reload of a list shows the old rows before a skeleton takes their place. */
export const SLOW_LOAD_MS = 300;

/** True once `loading` has held for SLOW_LOAD_MS, and false the moment it ends. */
export function useSlowLoad(loading: boolean): boolean {
  const [slow, setSlow] = useState(false);

  if (!loading && slow) setSlow(false);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_LOAD_MS);

    return () => clearTimeout(timer);
  }, [loading]);

  return loading && slow;
}
