import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";
import { foldName } from "@norish/shared/lib/fold-name";
import { USUALS_OFFERED } from "@norish/shared/lib/grocery-names";

import { useTRPC } from "../trpc";
import { useGroceriesMutations } from "./use-groceries-mutations";

export interface Usual {
  name: string;
  /** True only in `all`: tapped, and on the list since. */
  onList: boolean;
}

/**
 * The household's usuals that aren't on the list: `chips` for the row, and `all` for the list,
 * where one tapped keeps its place. Mount it per opening of Add.
 */
export function useUsuals() {
  const trpc = useTRPC();
  const { data: ranked = [] } = useQuery({
    ...trpc.groceries.usuals.queryOptions(),
    staleTime: 0,
  });
  // Undefined until the list is read, so nothing on it is offered for a moment.
  const { data: open } = useQuery({
    ...trpc.groceries.list.queryOptions(),
    select: (list) =>
      list.groceries.filter((line) => !line.isDone).map((line) => foldName(line.name ?? "")),
  });
  const { addGroceries, createRecurringGrocery } = useGroceriesMutations();
  const [tapped, setTapped] = useState<ReadonlySet<string>>(new Set());
  const onList = new Set(open);
  const isOn = (name: string) => onList.has(foldName(name));
  const known = open ? ranked : [];
  const chips = known.filter((name) => !isOn(name)).slice(0, USUALS_OFFERED);
  const all = known.filter((name) => tapped.has(name) || !isOn(name)).slice(0, USUALS_OFFERED);
  const usual = (name: string): Usual => ({ name, onList: isOn(name) });

  return {
    chips: chips.map(usual),
    all: all.map(usual),
    /** Adds one by its name as it stands: nothing is read out of it, so no amount is guessed. */
    add: (name: string, storeId: string | null, repeat: RecurrencePattern | null = null) => {
      setTapped((names) => new Set(names).add(name));
      if (repeat) createRecurringGrocery(name, repeat, storeId);
      else void addGroceries([{ name, amount: null, unit: null, storeId }]);
    },
  };
}
