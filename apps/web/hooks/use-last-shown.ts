import { useState } from "react";

/** The value, or the last one it had while it is null: a panel keeps drawing it as it slides away. */
export function useLastShown<T>(value: T | null): T | null {
  const [shown, setShown] = useState(value);

  if (value != null && value !== shown) setShown(value);

  return value ?? shown;
}
