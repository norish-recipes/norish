import { successNotification } from "@/lib/haptics";

import type { PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { FoundFood } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { usePantryField } from "@norish/shared-react/groceries";

/** The Pantry field whose `keep` and `keepPlain` give the success haptic when they add a food. */
export function useKeepingField(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules
) {
  const field = usePantryField(items, locale, rules);

  return {
    ...field,
    keep: (food: string | PickedFood, catalogue?: readonly FoundFood[]) => {
      const kept = field.keep(food, catalogue);

      if (kept) successNotification();

      return kept;
    },
    keepPlain: (food: string | PickedFood) => {
      field.keepPlain(food);
      successNotification();
    },
  };
}
