import { useEffect, useState } from "react";

import type { IngredientItem } from "./types";
import { useConnectivity } from "../offline/react";
import { useSlowLoad } from "../slow-load";
import { useIngredientSearchQuery } from "./use-ingredient-query";

/** How long typing pauses before the catalogue is searched, as in the ingredient picker. */
const SEARCH_DELAY_MS = 250;
/** The catalogue is searched from this many characters on. */
const SEARCH_MIN_LENGTH = 2;
/** How many catalogue foods are offered below the kept ones. */
const CATALOGUE_MATCHES = 8;

/** The catalogue foods the field's text finds that the household does not keep: none offline. The
 * last answer's foods stay while the next is read; `searching` holds until the answer is for the
 * text now in the field, and `loading` (a skeleton) only for a first read or a slow one. */
export function usePantryCatalogue(
  typed: string,
  locale: string,
  keptIngredientIds: ReadonlySet<string>
): { matches: IngredientItem[]; searching: boolean; loading: boolean } {
  const { isOffline } = useConnectivity();
  const [search, setSearch] = useState(typed);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [typed]);

  const { items, hasData, isLoading, isPlaceholderData } = useIngredientSearchQuery(
    !isOffline && search.length >= SEARCH_MIN_LENGTH ? search : null,
    locale,
    { listedOnly: false, keepPrevious: true }
  );

  const asked = !isOffline && typed.length >= SEARCH_MIN_LENGTH;
  const answered = asked && search === typed && !isLoading && !isPlaceholderData;
  const searching = asked && !answered;
  const slow = useSlowLoad(searching);

  return {
    matches:
      asked && hasData
        ? items.filter((food) => !keptIngredientIds.has(food.id)).slice(0, CATALOGUE_MATCHES)
        : [],
    searching,
    loading: searching && (!hasData || slow),
  };
}
