import { useQuery } from "@tanstack/react-query";

import type { StoreDto } from "@norish/shared/contracts";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";
import { parseEditedGroceryLine } from "@norish/shared/lib/ingredient-line";
import { foodName } from "@norish/shared/lib/ingredient-names";
import { sameListedFood } from "@norish/shared/lib/pantry";

import { useSpellingRules, useUnitsQuery } from "../config";
import { useTRPC } from "../trpc";
import { findCachedStoreIdForName, useGroceriesMutations } from "./use-groceries-mutations";
import { useGroceriesQuery } from "./use-groceries-query";
import { useToAdd } from "./use-pantry-to-add";
import { useStoresQuery } from "./use-stores-query";

/** A row of the Groceries "to add" list, and the Store it goes to. */
export interface GroceryToAdd {
  key: string;
  name: string;
  amount: number | null;
  unit: string | null;
  store: StoreDto | null;
}

/** The Groceries "to add" list: the same list, its rows a name, an amount and a Store each, no
 * dates. Add puts them on the list as typed groceries are. */
export function useGroceriesToAdd() {
  const trpc = useTRPC();
  const rules = useSpellingRules();
  const { units } = useUnitsQuery();
  const { stores } = useStoresQuery();
  const { groceries } = useGroceriesQuery();
  const { addGroceries } = useGroceriesMutations();
  // Read as the list opens, so nothing heard leaves the device to find its Store.
  const { data: foodStores = [] } = useQuery({
    ...trpc.stores.foodStores.queryOptions(),
    staleTime: 0,
  });
  const { take, replaceGroup, ...list } = useToAdd(rules);

  /** The Store given by hand, else the one an add without a Store goes to: its open line's, then
   * the one the household last sent this food to. */
  const storeOf = (name: string, chosen: string | null): StoreDto | null => {
    const ids = [
      chosen,
      findCachedStoreIdForName(name, groceries),
      foodStores.find((food) => sameListedFood(name, food, rules))?.storeId,
    ];

    return ids.map((id) => stores.find((store) => store.id === id)).find(Boolean) ?? null;
  };
  const linesOf = (rows: typeof list.rows) =>
    rows.flatMap((row): GroceryToAdd[] => {
      if (row.status !== "food") return [];
      const { key, amount, unit, storeId } = row;
      const name = foodName(row.food);

      return [{ key, name, amount, unit, store: storeOf(name, storeId) }];
    });

  return {
    ...list,
    undated: true,
    replaceGroup: (group: string, drafts: Parameters<typeof replaceGroup>[1]) =>
      replaceGroup(
        group,
        drafts.map((draft) => ({ ...draft, expiryDate: null }))
      ),
    lines: linesOf(list.rows),
    /** Gives a row its Store; null goes back to where the grocery went before. */
    setStore: (key: string, storeId: string | null) => list.edit(key, { storeId }),
    /** A row as text to correct: it is the member's from then on, no later reading changes it. */
    open: (
      { key, ...line }: GroceryToAdd,
      formatUnit: (unit: string, amount: number | null) => string
    ) => {
      list.edit(key, {});

      return formatEditableIngredient(line, formatUnit);
    },
    /** A row's corrected text; false where it names nothing to add. */
    correct: ({ key, unit, name }: GroceryToAdd, text: string): boolean => {
      const line = parseEditedGroceryLine(text, { unit, name }, units);

      return (
        line !== null && list.edit(key, { food: line.name, amount: line.amount, unit: line.unit })
      );
    },
    /** Adds every row, together. */
    save: () => {
      const { ready } = take();

      if (ready.length > 0)
        addGroceries(
          linesOf(ready).map(({ key: _, store, ...line }) => ({
            ...line,
            storeId: store?.id ?? null,
          }))
        );
    },
  };
}
