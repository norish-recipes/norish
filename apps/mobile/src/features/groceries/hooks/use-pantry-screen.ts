import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { useWindowLayout } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useSpellingRules } from "@norish/shared-react/config";
import {
  useOnTheList,
  usePantryQuery,
  usePantrySuggestions,
  usePutOnTheList,
} from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { pantryFoods, searchPantry } from "@norish/shared/lib/pantry";

import type { PantryActions } from "../components/pantry-rows";
import { pantryRows } from "../utils/pantry-rows";
import { useKeepingField } from "./use-keeping-field";

/** The Pantry's state, held by the Groceries page so it outlives a switch to the list: what the
 * field narrows (it only filters), what is folded, and what a row does. */
export function usePantryScreen() {
  const intl = useIntl();
  const router = useRouter();
  const rules = useSpellingRules();
  const { items, isRead, isUnavailable } = usePantryQuery();
  const { suggestions: offered } = usePantrySuggestions(items);
  const onTheList = useOnTheList(items);
  const { put } = usePutOnTheList(intl.locale);
  const { draft, setDraft, typed, keepPlain } = useKeepingField(items, intl.locale, rules);
  const [startedEmpty, setStartedEmpty] = useState<boolean | null>(null);
  const [folded, setFolded] = useState<boolean | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { unfolded } = useWindowLayout();
  // Two cards a row; one once the text is too large for two to hold their words.
  const columns = useWindowDimensions().fontScale > 1.5 ? 1 : 2;
  const foods = pantryFoods(items, intl.locale, rules);
  // A food is found by any of its entries, and shown with all of them.
  const found = new Set(searchPantry(items, typed, intl.locale, rules));
  const kept = foods.filter((food) => food.entries.some((entry) => found.has(entry)));

  // "From your recipes" opens when the Pantry was empty as it was first read.
  if (startedEmpty === null && isRead) setStartedEmpty(items.length === 0);

  const suggestionsOpen = folded === null ? startedEmpty === true : !folded;
  const rows = pantryRows(
    { foods, kept, onTheList, offered },
    { typed, suggestionsOpen, showAll, columns, unfolded }
  );

  useIngredientIcons([
    ...items.map((item) => item.ingredientId),
    ...(suggestionsOpen ? offered.map((food) => food.ingredientId) : []),
  ]);

  const actions: PantryActions = {
    open: (item, restock) =>
      router.push({
        pathname: TAB_ROUTES.groceries.food,
        params: { id: item.id, ...(restock && { restock: "1" }) },
      }),
    putOnTheList: put,
    // Only "From your recipes" rows keep from this page.
    keep: keepPlain,
    fold: setFolded,
    showMore: () => setShowAll(true),
  };

  return {
    rows,
    actions,
    field: { draft, setDraft },
    // Until a read holds data the Pantry is unknown, not empty: the rows wait and the field is inert.
    isRead,
    isUnavailable,
  };
}

export type PantryScreen = ReturnType<typeof usePantryScreen>;
