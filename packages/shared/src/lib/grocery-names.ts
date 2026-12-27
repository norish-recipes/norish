import { foldName } from "./fold-name";

/** A name or unit as an add compares it to merge into a line: spaces around it and case aside. */
export const mergeKey = (text: string | null | undefined) => (text ?? "").trim().toLowerCase();

/** A written name with how many groceries carry it and when the newest was created. */
export interface GroceryNameCount {
  name: string;
  count: number;
  newest: Date;
}

/** One entry per fold, in its newest spelling; unnamed groceries and names that fold to nothing are left out. */
function mergeByFold(rows: readonly GroceryNameCount[]): GroceryNameCount[] {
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

  return [...merged.values()];
}

/** The most kept groceries first, then the newest. */
const mostKept = (a: GroceryNameCount, b: GroceryNameCount) =>
  b.count - a.count || b.newest.getTime() - a.newest.getTime() || a.name.localeCompare(b.name);

/** One name per fold, the most written first. */
export function mergeGroceryNames(rows: readonly GroceryNameCount[]): string[] {
  return mergeByFold(rows)
    .sort(mostKept)
    .map(({ name }) => name);
}

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** The household's usuals, best first: written twice or more, ranked by times written ÷ (1 + months since last). */
export function usualNames(rows: readonly GroceryNameCount[], now = new Date()): string[] {
  const score = ({ count, newest }: GroceryNameCount) =>
    count / (1 + Math.max(0, now.getTime() - newest.getTime()) / MONTH_MS);

  return mergeByFold(rows)
    .filter(({ count }) => count > 1)
    .sort((a, b) => score(b) - score(a) || mostKept(a, b))
    .map(({ name }) => name);
}

/** How many usuals Add offers. */
export const USUALS_OFFERED = 20;
