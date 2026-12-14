import type { FoundFood } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { heldAs, readTypedFoods } from "@norish/shared/lib/pantry";

/** The found food `typed` names by the Pantry's own grouping, as the field's `canAdd` asks it: any of
 * its names, plurals and a note counted, so no custom entry repeats it. A comma list names several. */
export function foodNamedAsTyped<T extends FoundFood>(
  typed: string,
  foods: readonly T[],
  rules: SpellingRules
): T | undefined {
  const [named] = readTypedFoods(typed, foods.map(heldAs), rules).named;

  return foods.find((food) => food.id === named?.ingredientId);
}
