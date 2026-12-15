import type { PantryAddStep, PickedFood } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";

/** A food the Add sheet opens with: at its entry step, or already on its "to add" list. */
export type PantryAddStart = { food: PickedFood; step: boolean };

/** A step the entry sheet shows; `finish` is its Done, false where the list refused it. */
export type PantryEntryRequest = {
  step: PantryAddStep;
  detail?: string;
  finish: (stock: PantryStock) => boolean;
};

// The sheets are routes of their own, so what a route cannot carry crosses here, taken once.
function slot<T>() {
  let pending: T | null = null;

  return {
    request: (value: T) => {
      pending = value;
    },
    take: () => {
      const value = pending;

      pending = null;

      return value;
    },
  };
}

export const pantryAddStart = slot<PantryAddStart>();
export const pantryEntry = slot<PantryEntryRequest>();
