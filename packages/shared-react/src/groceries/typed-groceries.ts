import { LINE_BREAKS } from "@norish/shared/lib/grocery-lines";

import type { useGroceriesToAdd } from "./use-groceries-to-add";

type List = Pick<ReturnType<typeof useGroceriesToAdd>, "read" | "fill" | "rows">;

/** What the Add field holds, for both screens: one grocery, or several that go to the "to add"
 * list. `onFill` runs when the list takes them. */
export function typedGroceries(
  list: List,
  itemName: string,
  setItemName: (name: string) => void,
  onFill?: () => void
) {
  const foods = list.read(itemName);
  const several = foods.length > 1;
  const fill = (named: string[]) => {
    list.fill(named);
    setItemName("");
    onFill?.();
  };

  return {
    /** The one grocery the field names, without a list's marks or a trailing comma. */
    typed: several ? itemName.trim() : (foods[0] ?? ""),
    several,
    /** Whether the form's Store and repeat show: the rows have Stores of their own. */
    showsForm: !several && (itemName.trim() !== "" || list.rows.length === 0),
    /** Puts several typed foods on the list, to be checked; false for one. */
    split: () => {
      if (several) fill(foods);

      return several;
    },
    /** Reads a text with line breaks, which only a paste brings, at once; false for any other. */
    takeLines: (text: string) => {
      if (!LINE_BREAKS.test(text)) return false;
      const named = list.read(text);

      if (named.length > 1) fill(named);
      else setItemName(named[0] ?? "");

      return true;
    },
  };
}
