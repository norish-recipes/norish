import type { GroceryDto, RecurringGroceryDto } from "@norish/shared/contracts";
import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import { recurrencePatternOf } from "@norish/shared/contracts/recurrence";
import { formatEditableIngredient, isLineEdited } from "@norish/shared/lib/grocery-lines";

import { useGroceriesMutations } from "./use-groceries-mutations";
import { useGroceryFormState } from "./use-grocery-form-state";

/** Deletes groceries the way the list does: repeating ones through their repeat, plain ones in one call. */
export function useDeleteGrocery() {
  const { deleteGroceries, deleteRecurringGrocery } = useGroceriesMutations();

  return (lines: { grocery: GroceryDto; recurring: RecurringGroceryDto | null }[]) => {
    const plainIds: string[] = [];
    const recurringIds = new Set<string>();

    for (const { grocery, recurring } of lines) {
      if (recurring) recurringIds.add(recurring.id);
      else plainIds.push(grocery.id);
    }
    recurringIds.forEach((id) => deleteRecurringGrocery(id));
    if (plainIds.length > 0) deleteGroceries(plainIds);
  };
}

const samePattern = (a: RecurrencePattern | null, b: RecurrencePattern | null) =>
  a?.rule === b?.rule && a?.interval === b?.interval && a?.weekday === b?.weekday;

/** A grocery's edit: its field, which shows the grocery in the reader's units until typed in, and
 * what saving writes (a repeat updated, a plain grocery that gains one made repeating, or an update). */
export function useGroceryEdit(
  grocery: GroceryDto,
  recurringGrocery: RecurringGroceryDto | null,
  formatUnitOnly: (unit: string, amount: number | null) => string
) {
  const { deleteGroceries, createRecurringGrocery, updateGrocery, updateRecurringGrocery } =
    useGroceriesMutations();
  const deleteGrocery = useDeleteGrocery();
  const startText = formatEditableIngredient(grocery, formatUnitOnly);
  const form = useGroceryFormState(
    startText,
    recurringGrocery && recurrencePatternOf(recurringGrocery)
  );

  const save = (
    itemName: string,
    pattern: RecurrencePattern | null,
    storeId?: string | null,
    purchaseAmount?: number | null
  ) => {
    // The start text saved with nothing changed writes nothing: the row stays as stored.
    const unchanged =
      !isLineEdited(itemName, startText) &&
      storeId === undefined &&
      (purchaseAmount ?? null) === (grocery.purchaseAmount ?? null) &&
      samePattern(pattern, recurringGrocery && recurrencePatternOf(recurringGrocery));

    if (unchanged) return;
    if (recurringGrocery) {
      // Already recurring - update the recurring grocery (store change included)
      updateRecurringGrocery(
        recurringGrocery.id,
        grocery.id,
        itemName,
        pattern,
        storeId,
        purchaseAmount
      );
    } else if (pattern) {
      // Convert regular grocery to recurring without racing an update against the delete.
      createRecurringGrocery(
        itemName,
        pattern,
        storeId !== undefined ? storeId : grocery.storeId,
        purchaseAmount,
        grocery.id
      );
      deleteGroceries([grocery.id]);
    } else {
      // Simple update
      updateGrocery(grocery.id, itemName, storeId, purchaseAmount);
    }
  };
  const remove = () => deleteGrocery([{ grocery, recurring: recurringGrocery }]);

  return { ...form, startText, save, remove };
}
