import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { StoreDto } from "@norish/shared/contracts";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";
import { groupBy } from "@norish/shared/lib/group-by";
import { parseEditedGroceryLine } from "@norish/shared/lib/ingredient-line";
import { foodName } from "@norish/shared/lib/ingredient-names";

import { useSpellingRules, useUnitsQuery } from "../config";
import { useTRPC } from "../trpc";
import { useGroceriesMutations } from "./use-groceries-mutations";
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
  const { take, ...list } = useToAdd(rules);
  const [saving, setSaving] = useState(false);

  const linesOf = (rows: typeof list.rows) =>
    rows.flatMap((row) => {
      if (row.status !== "food") return [];
      const { key, amount, unit } = row;
      // A Store deleted since it was given is none.
      const store = stores.find(({ id }) => id === row.storeId);

      return [{ key, name: foodName(row.food), amount, unit, storeId: store?.id ?? null, store }];
    });
  const rows = linesOf(list.rows);
  // Which Store a row goes to is the server's to say, as its add decides it.
  const { data: answers = [] } = useQuery({
    ...trpc.speech.groceryStores.queryOptions(
      rows.map(({ key: id, name, unit, storeId }) => ({ id, name, unit, storeId }))
    ),
    enabled: rows.length > 0,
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

  /** Adds every row, those with a Store given by hand a Store at a time, so that one since deleted
   * holds up only its own. A row leaves once added or Queued; true where all did. */
  const save = async (): Promise<boolean> => {
    if (saving) return false;
    const listed = (key: string) => list.latestRows().some((row) => row.key === key);
    let all = true;

    setSaving(true);
    for (const batch of groupBy(linesOf(list.latestRows()), (line) => line.storeId).values()) {
      const sent = batch.filter(({ key }) => listed(key));

      if (sent.length === 0) continue;
      // The member's from here on: no later reading changes what is being added.
      for (const { key } of sent) list.edit(key, {});
      const added = await addGroceries(
        sent.map(({ name, amount, unit, storeId }) => ({ name, amount, unit, storeId }))
      );

      if (added) take(sent.map(({ key }) => key));
      else all = false;
    }
    setSaving(false);

    return all;
  };

  return {
    ...list,
    canSave: list.canSave && !saving,
    undated: true,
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
        line !== null && list.edit(key, { food: line.name, amount: line.amount, unit: line.unit })
      );
    },
    /** Add: the typed grocery, then the rows. Once those are in, what is still being read keeps the
     * view for another Add, else it is finished. */
    add: ({
      typed,
      reading,
      saved,
      finish,
    }: {
      typed: (() => void) | null;
      reading: boolean;
      saved: () => void;
      finish: () => void;
    }) => {
      typed?.();
      void save().then((all) => {
        if (all) (reading ? saved : finish)();
      });
    },
  };
}
