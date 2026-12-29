import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { FoundFood, PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import {
  isHoldablePantryAmount,
  isInPantry,
  isPlainPantryAdd,
  pantryFoods,
  readTypedFoods,
} from "@norish/shared/lib/pantry";
import { readPantryText } from "@norish/shared/lib/pantry-text";
import { foodKey } from "@norish/shared/lib/spelling-keys";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PickedFood } from "./types";
import { useUnitsQuery } from "../config";
import { currentHousehold } from "../offline/household";
import { draftHere, markHousehold } from "../offline/optimistic-updates";
import { useHousehold } from "../reader/use-household";
import { useToday } from "../reader/use-today";
import { foodsOfEntries } from "./use-pantry-foods";
import { usePantryMutations } from "./use-pantry-mutations";

/** What is typed, and the stock set by hand, in the household it was typed in. */
interface Typing extends HouseholdMark {
  draft: string;
  changed: Partial<PantryStock>;
}

/** The Pantry's one field: its text, the name in it (`typed`), the kept foods of that name (`known`)
 * and the stock, read from the text until set by hand. A household switch empties it. */
export function usePantryField(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules,
  first = ""
) {
  const { addPantryIngredient } = usePantryMutations();
  const { units } = useUnitsQuery();
  const today = useToday();
  const queryClient = useQueryClient();
  const empty = (): Typing => ({ ...markHousehold(queryClient), draft: "", changed: {} });
  const [kept, setKept] = useState<Typing>(() => ({ ...empty(), draft: first }));
  const here = () => draftHere(currentHousehold(queryClient), kept);
  const typing = here() ?? empty();
  const { draft, changed } = typing;

  // A household switch renders again through its read, and the text empties.
  useHousehold();
  if (typing !== kept) setKept(typing);
  const { name: typed, ...read } = readPantryText(draft, locale, units);
  const stock: PantryStock = { ...read, ...changed };
  const { amount, unit, expiryDate } = stock;
  const holdable = isHoldablePantryAmount(amount);
  // A typed name the entry can't hold; a picked food sends its id, not its name.
  const fits = (food: string | PickedFood) =>
    typeof food !== "string" || food.trim().length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH;
  const { foods, named } = readTypedFoods(typed, items, rules);
  // A food still at home can be added again only as an entry of its own. A list always can.
  const canAdd =
    foodKey(typed, rules) !== "" &&
    // The server's rule: a unit alone ("g") is no food, and a list adds the foods beside it.
    foods.some((food) => !namesNoFood(food)) &&
    holdable &&
    fits(typed) &&
    !(isPlainPantryAdd(stock) && named.some((item) => isInPantry(item, today)));

  const setDraft = (text: string) => setKept((held) => ({ ...held, draft: text }));
  const setStock = (given: Partial<PantryStock>) =>
    setKept((held) => ({ ...held, changed: { ...held.changed, ...given } }));
  const clear = () => setKept(empty());
  const add = (food: string | PickedFood, given: PantryStock, catalogue?: readonly FoundFood[]) => {
    const name = foodDisplayName(food, locale);

    void addPantryIngredient(food, name, given, { splitCommas: true, locale, catalogue });
    clear();
  };

  /** False where nothing was added: an amount or a name the entry can't hold. A typed text is shown
   * as read among the `catalogue` foods found too. */
  const keep = (food: string | PickedFood, catalogue?: readonly FoundFood[]) => {
    // Typed in a household since switched away from: it belongs to none.
    const held = here() !== null && holdable && fits(food);

    if (held) add(food, stock, catalogue);

    return held;
  };

  return {
    draft,
    setDraft,
    typed,
    known: foodsOfEntries(pantryFoods(items, locale, rules), named),
    amount,
    unit,
    expiryDate,
    setStock,
    clear,
    canAdd,
    keep,
  };
}
