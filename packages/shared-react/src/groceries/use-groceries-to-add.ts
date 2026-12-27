import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { StoreDto } from "@norish/shared/contracts";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { formatEditableIngredient, readGroceryList } from "@norish/shared/lib/grocery-lines";
import { parseEditedGroceryLine, parseGroceryLine } from "@norish/shared/lib/ingredient-line";
import { foodName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { useSpellingRules, useUnitsQuery } from "../config";
import { useTRPC } from "../trpc";
import { useGroceriesMutations } from "./use-groceries-mutations";
import { usePantryQuery } from "./use-pantry-query";
import { useToAdd } from "./use-pantry-to-add";
import { useStoresQuery } from "./use-stores-query";

/** A row of the Groceries "to add" list. */
export interface GroceryToAdd {
  key: string;
  name: string;
  amount: number | null;
  unit: string | null;
  /** The Store given by hand, the only one Add sends. */
  storeId: string | null;
  /** The Store it goes to: that one, else the server's; undefined while the server hasn't said. */
  store: StoreDto | null | undefined;
}

/** The Groceries "to add" list: the same list, its rows a name, an amount and a Store each, no
 * dates. Add puts them on the list as typed groceries are. */
export function useGroceriesToAdd() {
  const trpc = useTRPC();
  const rules = useSpellingRules();
  const { units } = useUnitsQuery();
  const { stores } = useStoresQuery();
  const { addGroceries } = useGroceriesMutations();
  const { items: pantry } = usePantryQuery();
  const { take, ...list } = useToAdd(rules);
  const [adding, setAdding] = useState(0);

  const linesOf = (rows: typeof list.rows) =>
    rows.flatMap((row) => {
      if (row.status !== "food") return [];
      const { key, amount, unit } = row;
      // A Store deleted since it was given is none.
      const store = stores.find(({ id }) => id === row.storeId);

      return [{ key, name: foodName(row.food), amount, unit, storeId: store?.id ?? null, store }];
    });
  const rows = linesOf(list.rows);
  // A longer name is refused with the whole question; its row just shows no Store yet.
  const asked = rows.filter(({ name }) => name.length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH);
  // Which Store a row goes to is the server's to say, as its add decides it.
  const { data: answers = [] } = useQuery({
    ...trpc.speech.groceryStores.queryOptions(
      asked.map(({ key: id, name, unit, storeId }) => ({ id, name, unit, storeId }))
    ),
    enabled: asked.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
  });
  const lines = rows.map((row): GroceryToAdd => {
    const { key, name, unit } = row;
    const answer = answers.find((one) => one.id === key && one.name === name && one.unit === unit);

    if (row.store || !answer) return row;

    return {
      ...row,
      store: answer.storeId === null ? null : stores.find(({ id }) => id === answer.storeId),
    };
  });

  /** Adds the rows that `fit` an amount column, or those that don't. They leave the list at once,
   * and come back if the add fails. */
  const send = (fit: boolean) => {
    const { ready, putBack } = take((row) => isHoldablePantryAmount(row.amount) === fit);

    if (ready.length === 0) return;
    setAdding((adds) => adds + 1);
    void addGroceries(
      linesOf(ready).map(({ name, amount, unit, storeId }) => ({ name, amount, unit, storeId }))
    ).then((added) => {
      if (!added) putBack();
      setAdding((adds) => adds - 1);
    });
  };

  /** Adds every row. An amount too large goes apart, so its refusal takes no other row with it. */
  const save = () => {
    send(true);
    send(false);
  };

  /** Puts typed foods on the list, each with its amount and unit. */
  const fill = (foods: readonly string[]) => {
    for (const food of foods) {
      const line = parseGroceryLine(food, units);

      if (line) list.add(line.name, { amount: line.amount, unit: line.unit }, { written: true });
    }
  };

  return {
    ...list,
    /** The groceries a typed or pasted text names (`readGroceryList`). */
    read: (text: string) => readGroceryList(text, pantry, rules),
    fill,
    undated: true,
    adding: adding > 0,
    lines,
    /** Gives a row its Store; null leaves it to the server again. */
    setStore: (key: string, storeId: string | null) => list.edit(key, { storeId }),
    /** A row as text to correct: it is the member's from then on, no later reading changes it. */
    open: (line: GroceryToAdd, formatUnit: (unit: string, amount: number | null) => string) => {
      list.edit(line.key, {});

      return formatEditableIngredient(line, formatUnit);
    },
    /** A row's corrected text; false where it names nothing to add. */
    correct: ({ key, unit, name }: GroceryToAdd, text: string): boolean => {
      const line = parseEditedGroceryLine(text, { unit, name }, units);

      return (
        line !== null &&
        list.edit(key, { food: line.name, amount: line.amount, unit: line.unit }, { written: true })
      );
    },
    /** Add: the typed grocery, then the rows. What follows, once those are in and all said is read,
     * is the talk's to do, which `saved` asks. */
    add: (typed: (() => void) | null, saved: () => void) => {
      typed?.();
      save();
      saved();
    },
  };
}
