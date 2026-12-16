import { useEffect, useState } from "react";
import { useLargeText } from "@/hooks/use-large-text";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { useWindowLayout } from "@/lib/window-layout";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import {
  usePantryFoods,
  usePantryQuery,
  usePantrySuggestions,
  usePutOnTheList,
} from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { markHousehold } from "@norish/shared-react/offline";

import type { PantryActions } from "../components/pantry-rows";
import { pantryAddStart } from "../utils/pantry-add-requests";
import { pantryRows } from "../utils/pantry-rows";

/** The Pantry's state, held by the Groceries page so it outlives a switch to the list: what the
 * field narrows (it only filters), what is folded, and what a row does. */
export function usePantryScreen() {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { items, isRead, isUnavailable } = usePantryQuery();
  const { suggestions: offered } = usePantrySuggestions(items);
  const { put } = usePutOnTheList(intl.locale);
  const [draft, setDraft] = useState("");
  const [startedEmpty, setStartedEmpty] = useState<boolean | null>(null);
  const [folded, setFolded] = useState<boolean | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { unfolded } = useWindowLayout();

  useEffect(() => pantryAddStart.drop, []);
  // Two cards a row; one once the text is too large for two to hold their words.
  const columns = useLargeText() ? 1 : 2;
  const { foods, found, isOnTheList } = usePantryFoods(items, draft, intl.locale);

  // "From your recipes" opens when the Pantry was empty as it was first read.
  if (startedEmpty === null && isRead) setStartedEmpty(items.length === 0);

  const suggestionsOpen = folded === null ? startedEmpty === true : !folded;
  const rows = pantryRows(
    { foods, found, isOnTheList, offered },
    { typed: draft.trim(), suggestionsOpen, showAll, columns, unfolded }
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
    add: (food, step) => {
      if (pantryAddStart.request({ food, step, ...markHousehold(queryClient) }))
        router.push(TAB_ROUTES.groceries.pantryAdd);
    },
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
