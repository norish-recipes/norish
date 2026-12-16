import type { PantryIngredientDto } from "@norish/shared/contracts";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { sameListedFood } from "@norish/shared/lib/pantry";

import type { ToAddFood } from "./types";
import { useSpellingRules } from "../config";
import { usePantryField } from "./use-pantry-field";

/** A name typed under "Which food is this?": taken as typed, or null where it names no food. */
export function typedChoice(text: string): string | null {
  const name = text.trim();

  return name !== "" && !namesNoFood(name) ? name : null;
}

/** "Which food is this?" of both apps: the Pantry's field, starting at `first`, whose offers choose
 * their food, and a typed name with no match chosen as typed. */
export function useFoodChoice(
  items: readonly PantryIngredientDto[],
  locale: string,
  chosen: ToAddFood | null,
  onChoose: (food: ToAddFood | null) => void,
  first = ""
) {
  const rules = useSpellingRules();
  const field = usePantryField(items, locale, rules, first);

  return {
    // Until the member changes the text the server is asked nothing: a row's name offers the foods
    // on the device only.
    field: field.draft === first ? { ...field, typed: "" } : field,
    type: (text: string) => {
      field.setDraft(text);
      onChoose(typedChoice(text));
    },
    isChosen: (food: ToAddFood) => chosen !== null && sameListedFood(food, chosen, rules),
  };
}
