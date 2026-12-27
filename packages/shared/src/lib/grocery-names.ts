import { foldName } from "./fold-name";

/** A name or unit as an add compares it to merge into a line: spaces around it and case aside. */
export const mergeKey = (text: string | null | undefined) => (text ?? "").trim().toLowerCase();

/** A written name with how many groceries carry it and when the newest was created. */
export interface GroceryNameCount {
  name: string;
  count: number;
  newest: Date;
}

/**
 * One name per fold, in its newest spelling: the most kept groceries first, then the newest.
 * Unnamed groceries and names that fold to nothing are left out.
 */
export function mergeGroceryNames(rows: readonly GroceryNameCount[]): string[] {
  const merged = new Map<string, GroceryNameCount>();

  for (const row of rows) {
    const key = foldName(row.name);

    if (key === "") continue;

    const held = merged.get(key);

    merged.set(key, {
      name: !held || row.newest > held.newest ? row.name : held.name,
      count: (held?.count ?? 0) + row.count,
      newest: held && held.newest > row.newest ? held.newest : row.newest,
    });
  }

  return [...merged.values()]
    .sort(
      (a, b) =>
        b.count - a.count || b.newest.getTime() - a.newest.getTime() || a.name.localeCompare(b.name)
    )
    .map(({ name }) => name);
}
