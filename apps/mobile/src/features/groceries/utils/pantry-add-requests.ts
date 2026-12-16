import type { PantryAddStart, PantryAddStep } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";

/** A step the entry sheet shows; `finish` is its Done, false where the list refused it. */
type PantryEntryRequest = {
  step: PantryAddStep;
  detail?: string;
  finish: (stock: PantryStock) => boolean;
};

// The sheets are routes of their own, so what a route cannot carry crosses here, taken once. A
// request while one waits for its route is refused, so a second tap pushes nothing; the screen that
// made it drops it as it goes, so one whose route never came refuses nothing after.
function slot<T>() {
  let pending: T | null = null;

  return {
    request: (value: T): boolean => {
      if (pending !== null) return false;
      pending = value;

      return true;
    },
    take: () => {
      const value = pending;

      pending = null;

      return value;
    },
    drop: () => {
      pending = null;
    },
  };
}

export const pantryAddStart = slot<PantryAddStart>();
export const pantryEntry = slot<PantryEntryRequest>();
