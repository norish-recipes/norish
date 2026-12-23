import type { UnitsMap } from "@norish/config/zod/server-config";

import { sameFood } from "./spelling-keys";
import {
  andsOf,
  asSpoken,
  ofLocale,
  readSpokenPhrase,
  withoutHesitations,
  wordOf,
} from "./spoken-pantry";
import { normalizeUnit } from "./unit-localization";

/** The language's "of" between a container and its food ("loaf of bread", "litres de lait"). */
const OF: Readonly<Record<string, readonly string[]>> = {
  en: ["of"],
  nl: ["van"],
  fr: ["de", "du", "des"],
  es: ["de", "del"],
  it: ["di", "del", "della"],
  pt: ["de", "do", "da"],
};

/** Everyday containers before "of" that are no unit ("loaf of bread"); the units are the others. */
const CONTAINERS: Readonly<Record<string, readonly string[]>> = {
  en: ["loaf", "loaves", "carton", "cartons", "tin", "tins", "tray", "trays", "punnet", "punnets"],
  fr: ["brique", "briques", "barquette", "barquettes"],
  es: ["cartón", "cartones", "bandeja", "bandejas"],
  it: ["pacco", "pacchi", "vaschetta", "vaschette"],
  pt: ["bandeja", "bandejas"],
};

const sameWords = (said: readonly string[], name: readonly string[]) =>
  said.length === name.length &&
  said.every((word, k) => word === name[k] || sameFood(word, name[k]));

/** Step 1: where each name is said, apart from the others, in order where the model's is; a name
 * that isn't said has no place. */
function placesOf(names: readonly string[][], words: readonly string[]) {
  const places: Array<{ name: readonly string[]; at: number; end: number }> = [];

  for (const name of names) {
    const free = words.flatMap((_, at) => {
      const end = at + name.length;
      const said = name.length > 0 && sameWords(words.slice(at, end), name);

      return said && places.every((one) => end <= one.at || at >= one.end) ? [at] : [];
    });
    const at = free.find((one) => one >= (places.at(-1)?.end ?? 0)) ?? free[0];

    if (at !== undefined) places.push({ name, at, end: at + name.length });
  }

  return places.sort((a, b) => a.at - b.at);
}

/** The row's name as the model's, also behind a container and "of" ("loaf of bread" is bread),
 * the container a unit or an everyday one ("leche de coco" stays). */
function asNamed(row: string, name: readonly string[], locale: string, units: UnitsMap) {
  const said = row.split(/\s+/);
  const words = said.map(wordOf);
  const before = words.slice(0, -name.length);
  const [container, of] = before.length === 2 ? before : [undefined, before[0]];
  const known = (word: string) =>
    Object.hasOwn(units, normalizeUnit(word, units)) ||
    (ofLocale(CONTAINERS, locale) ?? []).includes(word);

  if (!sameWords(words.slice(-name.length), name)) return null;
  if (before.length === 0) return row;
  const contained =
    before.length <= 2 &&
    (ofLocale(OF, locale) ?? []).includes(of!) &&
    (container === undefined || known(container));

  return contained ? said.slice(-name.length).join(" ") : null;
}

/** The On-device Model's names as rows, and the phrase's words, each `used` where a row was read
 * from it. Amounts and dates are only what the plain reading takes from the words around a name. */
export function checkSpokenFoods(
  foods: readonly string[],
  phrase: string,
  locale: string,
  units: UnitsMap,
  now = new Date()
) {
  const said = withoutHesitations(asSpoken(phrase), locale).split(/\s+/).filter(Boolean);
  const words = said.map(wordOf);
  const names = foods.map((food) => asSpoken(food).split(/\s+/).map(wordOf).filter(Boolean));
  const places = placesOf(names, words);
  const ands = andsOf(locale);
  const read = (from: number, to: number, atAnd = false) =>
    readSpokenPhrase(said.slice(from, to).join(" "), locale, units, { now, atAnd });
  const rows: ReturnType<typeof read> = [];
  const used = said.map(() => false);
  let from = 0;

  for (const [k, { name, at, end }] of places.entries()) {
    const next = places[k + 1]?.at;
    // Step 2: between two names the cut falls after the longest day said after the first, else
    // right after it.
    const dated = (cut: number) => {
      const day = read(from, cut);

      return day.length === 1 && day[0]!.expiryDate !== null;
    };
    const cut =
      next === undefined
        ? said.length
        : (Array.from({ length: next - end }, (_, i) => next - i).find(dated) ?? end);
    // A name that goes on after an "and" with an amount ("macaroni and two onions") is two foods.
    const joined = read(at, end, true)
      .slice(1)
      .some((part) => part.amount !== null);
    // Step 3: the longest piece around the name that reads as one row naming it, the amount's
    // words first. shortcut: at most 6 words before and 10 after, so a long ramble stays quick.
    const piece = () => {
      for (let start = Math.max(from, at - 6); start <= at; start++) {
        if (words[start] === "" || ands.includes(words[start]!)) continue;
        for (let to = Math.min(cut, end + 10); to >= end; to--) {
          const [row, ...more] = read(start, to);
          const named = row && more.length === 0 && asNamed(row.name, name, locale, units);

          if (named) return { start, to, found: [{ ...row, name: named }] };
        }
      }

      return null;
    };
    // Where none does, the name's own words are read as the plain reading reads them.
    const { start, to, found } = (!joined && piece()) || {
      start: at,
      to: end,
      found: read(at, end, true),
    };

    rows.push(...found);
    if (found.length) used.fill(true, start, to);
    from = Math.max(to, end);
  }

  return { rows, words: said.map((word, k) => ({ word, used: used[k]! })) };
}
