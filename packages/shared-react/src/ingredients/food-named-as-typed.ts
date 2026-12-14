import type { HeldFood } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { readTypedFoods } from "@norish/shared/lib/pantry";

/** The found food `typed` names by the rule of the Pantry field's `canAdd`: any of its names,
 * plurals and a note counted, so no custom entry repeats a found food. A comma list names several. */
export function foodNamedAsTyped<T extends HeldFood>(
  typed: string,
  foods: readonly T[],
  rules: SpellingRules
): T | undefined {
  return readTypedFoods(typed, foods, rules).named[0];
}
