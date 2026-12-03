import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { usePlatform } from "../platform";
import { useGroceriesMutations } from "./use-groceries-mutations";

/** A kept food, as much of it as putting it on the list needs. */
type KeptFood = { name: string; localeNames?: LocaleNames };

/** Running out of a kept food: one grocery named as the reader reads it, no amount or Store, and
 * optimistic and queued like any grocery. `put` returns an `undo`; `putAndTell` also toasts it. */
export function usePutOnTheList(locale: string) {
  const { createGroceriesFromData, deleteGroceries } = useGroceriesMutations();
  const { toast } = usePlatform();

  const put = (food: KeptFood): { undo: () => void } => {
    const name = ingredientDisplayName(food, locale);
    // A failed create says so itself, and puts the list back.
    const created = createGroceriesFromData([{ name, amount: null, unit: null }]);

    created.catch(() => undefined);

    return { undo: () => void created.then(deleteGroceries, () => undefined) };
  };

  const putAndTell = (food: KeptFood): void => {
    const { undo } = put(food);

    toast.show({
      severity: "success",
      title: toast.translate("groceries.pantry.putOnTheListToast"),
      actionLabel: toast.translate("groceries.pantry.undo"),
      onActionPress: undo,
    });
  };

  return { put, putAndTell };
}
