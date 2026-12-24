import { useState } from "react";

/** Whether a "to add" list's row joined it while it shows, by the row's key: marked for a moment. */
export function useJustRead(rows: ReadonlyArray<{ key: string }>) {
  const [first] = useState(() => new Set(rows.map(({ key }) => key)));

  return (key: string) => !first.has(key);
}
