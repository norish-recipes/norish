import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { textNamesFood } from "@norish/shared/lib/pantry";
import { commaFoods } from "@norish/shared/lib/spelling-keys";

/** The found food `typed` names by the rule of the Pantry field's `canAdd`: any of its names,
 * plurals and a note counted, so no custom entry repeats a found food. A comma list names several. */
export function foodNamedAsTyped<T extends { name: string; localeNames?: LocaleNames }>(
  typed: string,
  foods: readonly T[],
  rules: SpellingRules
): T | undefined {
  if (commaFoods(typed, rules).length > 1) return undefined;

  return foods.find((food) => textNamesFood(typed, food, rules));
}
