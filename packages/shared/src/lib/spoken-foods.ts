import type { UnitsMap } from "@norish/config/zod/server-config";

import { sameFood } from "./spelling-keys";
import { andsOf, ofLocale, readSpokenPhrase, withPercent, wordOf } from "./spoken-pantry";

/** The language's "of" between a container and its food ("loaf of bread", "litres de lait"). */
const OF: Readonly<Record<string, readonly string[]>> = {
  en: ["of"],
  nl: ["van"],
  fr: ["de", "du", "des"],
  es: ["de", "del"],
  it: ["di", "del", "della"],
  pt: ["de", "do", "da"],
};

const sameWords = (said: readonly string[], name: readonly string[]) =>
  said.length === name.length &&
  said.every((word, k) => word === name[k] || sameFood(word, name[k]));

/** Step 1: where each name is said, as the index of its first and after its last word, in order
 * and apart. Null where one isn't there. */
function placesOf(names: readonly string[][], words: readonly string[]) {
  const places: Array<[number, number]> = [];

  for (const name of names) {
    const from = places.at(-1)?.[1] ?? 0;
    const at = words.findIndex(
      (_, k) => k >= from && name.length > 0 && sameWords(words.slice(k, k + name.length), name)
    );

    if (at < 0) return null;
    places.push([at, at + name.length]);
  }

  return places;
}

/** The row's name as the model's, also behind a container and "of" ("loaf of bread" is bread). */
function asNamed(row: string, name: readonly string[], locale: string) {
  const said = row.split(/\s+/);
  const of = said.at(-name.length - 1);
  const container = said.length - name.length - 1;

  if (!sameWords(said.map(wordOf).slice(-name.length), name)) return null;
  if (said.length === name.length) return row;
  const contained = of !== undefined && (ofLocale(OF, locale) ?? []).includes(wordOf(of));

  return contained && container <= 1 ? said.slice(-name.length).join(" ") : null;
}

/** The On-device Model's names as rows, or null where the phrase doesn't read so. Each name's
 * words are cut from the phrase and read as the plain reading reads them; that reading must name
 * the food as the model did, so the rows are always the plain reading's. */
export function checkSpokenFoods(
  foods: readonly string[],
  phrase: string,
  locale: string,
  units: UnitsMap,
  now = new Date()
) {
  const said = withPercent(phrase).split(/\s+/).filter(Boolean);
  const names = foods.map((food) => withPercent(food).split(/\s+/).map(wordOf).filter(Boolean));
  const places = names.length ? placesOf(names, said.map(wordOf)) : null;
  const ands = andsOf(locale);
  const read = (from: number, to: number) => {
    let start = from;

    while (start < to && (ands.includes(wordOf(said[start]!)) || wordOf(said[start]!) === ""))
      start += 1;

    return readSpokenPhrase(said.slice(start, to).join(" "), locale, units, { now, atAnd: false });
  };

  if (!places) return null;
  const rows = [];
  let from = 0;

  for (const [at, [, end]] of places.entries()) {
    const next = places[at + 1]?.[0];
    // Step 2: between two names the cut falls after a day said after the first, else right after it.
    const dated = (cut: number) => {
      const day = read(from, cut);

      return day.length === 1 && day[0]!.expiryDate !== null;
    };
    const cut =
      next === undefined
        ? said.length
        : (Array.from({ length: next - end }, (_, k) => end + k + 1).find(dated) ?? end);
    // Step 3: each piece is read as one row that names its food.
    const [row, ...more] = read(from, cut);
    // A name that goes on after an "and" with an amount ("macaroni and two onions") is two foods.
    const joined = readSpokenPhrase(foods[at]!, locale, units, { now })
      .slice(1)
      .some((part) => part.amount !== null);
    const name = row && more.length === 0 && !joined && asNamed(row.name, names[at]!, locale);

    if (!name) return null;
    rows.push({ ...row, name });
    from = cut;
  }

  return rows;
}
