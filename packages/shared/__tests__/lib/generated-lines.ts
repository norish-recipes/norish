import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { unitSpellings } from "@norish/shared/lib/unit-localization";

const units = defaultUnits as UnitsMap;

/** A line of text and the language its words are in; `nameRule` is false where the text itself
 * puts a unit word at the front of the name. */
export interface GeneratedText {
  text: string;
  lang: string;
  nameRule: boolean;
}

/** A stored line as an older release wrote it. */
export interface GeneratedStored {
  amount: number | string | null;
  amountMax?: number | null;
  unit: string | null;
  name: string;
}

/** A seeded generator (mulberry32): the same lines on every run. */
function seeded(seed: number) {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = seeded(20261205);
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
const sample = <T>(items: readonly T[], count: number): T[] =>
  Array.from({ length: Math.min(count, items.length) }, () => pick(items));

/** A food in each language of the units map, none of them a unit word. */
export const FOODS: Readonly<Record<string, string>> = {
  en: "flour",
  de: "Mehl",
  nl: "bloem",
  fr: "farine",
  es: "harina",
  it: "zucchero",
  pt: "açúcar",
  da: "sukker",
  no: "sukker",
  fi: "sokeri",
  pl: "mąka",
  ru: "мука",
  bg: "брашно",
  ko: "밀가루",
  uk: "борошно",
  sv: "socker",
  ar: "طحين",
  cs: "mouka",
};

/** Every way an amount is written: comma and dot numbers of every shape, fractions, mixed numbers. */
const AMOUNTS = [
  "1", "2", "10", "00", "0,5", "0.5", ".5", "1,5", "2.5", "0,125", "0.125", "1,000", "1.000",
  "10,000", "1,0000", "887,054", "1,000.5", "1.000,5", "1,250", "1/2", "3/4", "1 1/2", "2 3/4",
  "10/15", "½", "1½", "¾", "⅛", "2 ½",
]; // prettier-ignore

/** Ends of a range, mixed shapes and an upper end below the lower one among them. */
const RANGE_PAIRS = [
  ["1", "2"],
  ["1,000", "1,500"],
  ["1.000", "1.500"],
  ["1,000", "2"],
  ["1", "1,500"],
  ["1/2", "1"],
  ["1 1/2", "2"],
  ["½", "2 ½"],
  ["2", "1"],
] as const;

const DASHES = ["-", "–", "—", "~", "−", "‐", "〜"];
const RANGE_WORDS = [...new Set(Object.values(RANGE_WORDS_BY_LANGUAGE).flat())];
const KEY_UNITS = ["g", "kg", "EL"];

/** The language a unit spelling belongs to: the locale of its short or plural form, else English. */
function localeOfSpelling(spelling: string, id: string): string {
  const unit = units[id]!;
  const form = [...(unit.short ?? []), ...(unit.plural ?? [])].find((f) => f?.name === spelling);

  return form?.locale ?? "en";
}

/** Every generated line of text, sorted and without repeats. */
export function generateTexts(): GeneratedText[] {
  const out: GeneratedText[] = [];
  const add = (text: string, lang = "en", nameRule = true) => out.push({ text, lang, nameRule });

  // Spellings of the map, sampled: three per unit, eight per language, a tenth of the multi-word
  // and dotted ones. Parsing costs about 2 ms a line, so the whole map does not fit in the run.
  const all = Object.entries(units).flatMap(([id, unit]) =>
    [...new Set(unitSpellings(id, unit))].map((spelling) => ({
      id,
      spelling,
      lang: localeOfSpelling(spelling, id),
    }))
  );
  const chosen = [
    ...Object.keys(units).flatMap((id) =>
      sample(
        all.filter((one) => one.id === id),
        3
      )
    ),
    ...Object.keys(FOODS).flatMap((lang) =>
      sample(
        all.filter((one) => one.lang === lang),
        8
      )
    ),
    ...all.filter(({ spelling }) => /[\s.]/.test(spelling) && random() < 0.1),
  ];

  for (const { spelling, lang } of chosen)
    add(`${pick(AMOUNTS)} ${spelling} ${FOODS[lang] ?? FOODS.en}`, lang);
  // Every amount shape before the units that decide how a comma reads.
  for (const unit of KEY_UNITS) for (const amount of AMOUNTS) add(`${amount} ${unit} Mehl`, "de");
  for (const amount of AMOUNTS) add(`${amount} eggs`);
  for (const amount of AMOUNTS) add(`${amount}g flour`);
  // Ranges with every separator and every language's range word, then mixed shaped ends.
  const seps = [
    ...DASHES.flatMap((d) => [d, ` ${d} `, ` ${d}`]),
    ...RANGE_WORDS.map((w) => ` ${w} `),
  ];

  const sampled = (n: number) => Array.from({ length: n }, () => pick(RANGE_PAIRS));

  for (const sep of seps) {
    for (const [from, to] of sampled(3)) add(`${from}${sep}${to} g Mehl`, "de");
    const [from, to] = pick(RANGE_PAIRS);

    add(`${from}${sep}${to} eggs`);
  }
  for (const sep of ["-", " bis "]) {
    for (const [from, to] of RANGE_PAIRS) add(`${from}${sep}${to} EL Öl`, "de");
  }
  for (const word of sample(RANGE_WORDS, 10)) add(`1 ${word} 2 ${word} 3 EL Öl`, "de");
  for (const word of sample(RANGE_WORDS, 10)) add(`1,000 ${word} 2 g Mehl`, "de");
  add("1 or 2 or 3 EL Öl");
  add("1 bis 2 bis 3 EL Öl", "de");
  // A multiplier sign after an amount, then every kind of character.
  const followers = [
    "400 g tins", "eggs", "Eier", "(400 g) tins", "-large eggs", "x2", "2", "à soupe", "éclair",
    ".", "ü", "Ö", "€", "#", "%", "/", "300", "g Mehl", "EL Öl",
  ]; // prettier-ignore

  for (const next of followers) {
    for (const sign of ["x", "X", "×"]) {
      for (let again = 0; again < 1; again++) {
        add(
          `${pick(["2", "1,5", "1/2", "2-3", "1 bis 2"])}${pick(["", " "])}${sign} ${next}`,
          "en",
          !/^(g Mehl|EL Öl)$/.test(next)
        );
      }
    }
  }
  // "c." and "fl. oz." as the units they are or the start of one, then words of four languages.
  const cWords: Record<string, string[]> = {
    fr: ["à soupe", "à café", "à s. de sucre", "à c. de sel", "de farine", "à soupe de farine"],
    pt: ["de sopa", "de chá", "de açúcar", "colher", "de sopa de açúcar"],
    es: ["de azúcar", "de harina", "sopera", "de sopa"],
    it: ["di zucchero", "di farina", "di sale", "da tè"],
  };

  for (const [lang, words] of Object.entries(cWords)) {
    for (const word of words) {
      for (let again = 0; again < 1; again++)
        add(`${pick(["1", "2", "1/2", "1,5"])} c. ${word}`, lang);
    }
  }
  for (const text of [
    "2 fl. oz. bourbon",
    "2 fl oz bourbon",
    "1 c. à s. huile",
    "1 c. à c.",
    "1 c.à.s. sel",
  ]) {
    add(text, "fr");
  }
  // Headings, list markers, parentheses, and units written in the middle or not at all.
  const headings = [
    "# Sauce", "## SAUCE", "### Für den Teig", "For the sauce:", "FOR SERVING:", "Für den Teig:",
    "INGREDIENTI per 12 persone:", "Per decorare:", "For serving: ice cream", "Pour la sauce",
    "Sauce", "Voor de saus:", "Topping:", "— Sauce —", "*Dressing*", "#", "1 Teig:", "Teig 2:",
  ]; // prettier-ignore

  for (const heading of headings) add(heading);
  const bodies = [
    "2 uova",
    "1 cup flour",
    "1,5 l Milch",
    "80 g Pecorino",
    "½ tsp salt",
    ".80 g di Pecorino",
  ];

  for (const marker of ["• ", "●", "- ", "* ", "– ", "— ", "⚫", "·", " ▪ ", "•⚫", "#", "# "]) {
    for (const body of sample(bodies, 2)) add(`${marker}${body}`);
  }
  for (const heading of headings.slice(0, 6)) add(`- ${heading}`);
  for (const text of [
    "2 (400 g) tins tomatoes",
    "1 (14-oz) can tomatoes",
    "2 EL (gehäuft) Mehl",
    "(optional) 2 EL Öl",
    "2 Eier (Größe M)",
    "1 EL Öl (oder Butter)",
    "2 cups (250 g) flour",
    "Salz (nach Geschmack)",
    "3 (2 cm) Scheiben Brot",
    "patate 400 g lesse",
    "Mehl 200 g",
    "farina 00",
    "Salz 1 TL",
    "n. B. Salz",
    "salt to taste",
    "Prise Salz",
    "Salz nach Geschmack",
    "0 to_taste Sale",
    "1 cup 2% milk",
    "2 lt Wasser",
    "1 kleine Zwiebel",
    "1 Fl. Wein",
    "-1,500 g Mehl",
    "",
  ]) {
    add(text);
  }
  const seen = new Set<string>();

  return out
    .filter(({ text }) => text && !seen.has(text) && seen.add(text))
    .sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
}

const NAMES = [
  "g Mehl", "EL Öl", "-1,500 g Mehl", "- 2 EL Öl", "bis 2 EL Öl", "– 2 cups milk", "to 2 cups milk",
  "à 2 c. à s. huile", "cups flour", "n. B. Salz", "c. à s. huile", "Dose Tomaten", "gram of flour",
  "g of Mehl", "EL TL Salz", "kg", "cup 2% milk", "tbsp. butter", "g #foo", "Fl. Wein", "lt Milch",
  "x Eier", "1,000 g Mehl", "-1.500 g Mehl", "Mehl", "flour", "# Sauce", "EL", "- 1 g", "-2EL Öl",
  "tot 2 el bloem", "bis 1,5 kg Mehl", "Salz\nPfeffer", "(14-oz) can tomatoes", "-500g Mehl",
]; // prettier-ignore

/** Stored lines as an older release wrote them, in their old shapes. */
export function generateStored(): GeneratedStored[] {
  const out: GeneratedStored[] = [];
  const amounts = [
    0,
    0.5,
    1,
    1.5,
    2,
    400,
    1000,
    1500,
    "1.000",
    "0.500",
    "1500.000",
    " 2 ",
    "x",
    null,
  ];

  for (const name of NAMES)
    for (let n = 0; n < 2; n++) out.push({ amount: pick(amounts), unit: null, name });
  for (const unit of [
    "el",
    "EL",
    "tbsp",
    "Gram",
    "gram",
    "cup",
    "liter",
    "l",
    "tl",
    "Esslöffel",
    "zz",
  ]) {
    for (const name of ["Mehl", "Salz", "EL Mehl"]) out.push({ amount: 2, unit, name });
  }
  // A unit spelling of the map at the front of a name, every 100th one.
  const spellings = Object.entries(units).flatMap(([id, unit]) => [
    ...new Set(unitSpellings(id, unit)),
  ]);

  for (const [at, spelling] of spellings.entries()) {
    if (at % 100 === 0) {
      out.push({ amount: 1, unit: null, name: `${spelling} Mehl` });
      out.push({ amount: null, unit: null, name: `${spelling} Salz` });
    }
  }
  out.push({ amount: 1, amountMax: 2, unit: null, name: "EL Öl" });

  return out;
}
