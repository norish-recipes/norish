import { create } from "zustand";

import type {
  PantryAddStart,
  PantryAddStep,
  ToAddFood,
  ToAddRow,
  usePantryAddScreen,
} from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";

/** A step the entry sheet shows; `finish` is its Done, with the food Change chose, false where the
 * list refused it. A scan's step is named by its row's key and read from the open Add sheet, as its
 * answer may still come. */
type PantryEntryRequest =
  | {
      step: PantryAddStep;
      detail?: string;
      finish: (stock: PantryStock, chosen?: ToAddFood) => boolean;
    }
  | { scan: string };

/** The open Add sheet, which the scanner and the entry step over it read and change. */
type PantryAddSheet = {
  adding: ReturnType<typeof usePantryAddScreen>;
  another: boolean;
  setAnother: (on: boolean) => void;
  /** Add: true where the sheet closes, false where it stays open, null with nothing to add. */
  save: () => boolean | null;
  /** A row's step, over whichever screen is in front. */
  openRow: (row: ToAddRow) => void;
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

/** The open Add sheet, published on each of its renders; null once it has gone. */
export const usePantryAddSheet = create<{ sheet: PantryAddSheet | null }>()(() => ({
  sheet: null,
}));
