import type { PantryIngredientDto } from "@norish/shared/contracts";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";

import type { ToAddFood } from "./types";
import { useSpellingRules } from "../config";
import { usePantryField } from "./use-pantry-field";
import { sameListedFood } from "./use-pantry-to-add";

/** A name typed under "Which food is this?": taken as typed, or null where it names no food. */
export function typedChoice(text: string): string | null {
  const name = text.trim();

  return name !== "" && !namesNoFood(name) ? name : null;
}

/** "Which food is this?" of both apps: the Pantry's field, whose offers choose their food, and a
 * typed name with no match chosen as typed. */
export function useFoodChoice(
  items: readonly PantryIngredientDto[],
  locale: string,
  chosen: ToAddFood | null,
  onChoose: (food: ToAddFood | null) => void
) {
  const rules = useSpellingRules();
  const field = usePantryField(items, locale, rules);

  return {
    field,
    type: (text: string) => {
      field.setDraft(text);
      onChoose(typedChoice(text));
    },
    isChosen: (food: ToAddFood) => chosen !== null && sameListedFood(food, chosen, rules),
  };
}
