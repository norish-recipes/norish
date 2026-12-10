import { useState } from "react";

/** Measured widths by key; a width already held sets no state, so a repeated layout renders nothing. */
export function useWidths() {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const record = (key: string, width: number) => {
    if (widths[key] !== width) setWidths((all) => ({ ...all, [key]: width }));
  };

  return [widths, record] as const;
}
