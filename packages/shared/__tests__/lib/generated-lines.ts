import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLine, withoutListMarkers } from "@norish/shared/lib/ingredient-line";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { unitSpellings } from "@norish/shared/lib/unit-localization";

const defaults = defaultUnits as UnitsMap;

/** A line of text and the language its words are in. */
export interface GeneratedText {
  text: string;
  lang: string;
}

/** A stored line as an older release wrote it. */
export interface GeneratedStored {
  amount: number | string | null;
  amountMax?: number | null;
  unit: string | null;
  name: string;
}

/** A stable 32-bit hash (FNV-1a) of a text. */
function hash(text: string): number {
  let h = 0x811c9dc5;

  for (const char of text) h = Math.imul(h ^ char.codePointAt(0)!, 0x01000193);

  return h >>> 0;
}

/** A seeded generator (mulberry32): the same numbers for the same seed. */
export function seeded(seed: number) {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks from one shape family's own stream, so a family's change moves only its own lines. */
function family(seed: number, name: string) {
  const random = seeded(hash(`${seed}:${name}`));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

  return {
    pick,
    sample: <T>(items: readonly T[], count: number): T[] =>
      Array.from({ length: Math.min(count, items.length) }, () => pick(items)),
  };
}

const SEED = 20261205;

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
  hu: "liszt",
};

/** Every way an amount is written: comma and dot numbers of every shape, fractions, mixed numbers. */
const AMOUNTS = [
  "1", "2", "10", "00", "0,5", "0.5", ".5", "1,5", "2.5", "0,125", "0.125", "1,000", "1.000",
  "10,000", "1,0000", "887,054", "887.054", "236.588", "1.125", "1,000.5", "1.000,5", "1,250",
  "1/2", "3/4", "1 1/2", "2 3/4", "10/15", "½", "1½", "1⅛", "¾", "⅛", "2 ½",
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

/** A text whose typed amount is zero ("0 EL Öl", "00 g Mehl"): it keeps today's reading, which no
 * editor text writes back. */
export const TYPED_ZERO = /^0+(?:[.,]0+)?(?![\d.,])/;

/** A line as JSON: amount, upper amount, unit and name. */
export const lineJson = (
  line: { amount: unknown; amountMax?: unknown; unit: unknown; name: unknown } | null
) => line && JSON.stringify([line.amount, line.amountMax ?? null, line.unit, line.name]);

const parsed = new Map<string, ReturnType<typeof parseIngredientLine>>();

/** A text's parse with the default units, once: each costs about 2 ms. */
export const parse = (text: string) =>
  parsed.get(text) ?? parsed.set(text, parseIngredientLine(text, defaults)).get(text)!;

/** The language a unit spelling belongs to: the locale of its short or plural form, else English. */
function localeOfSpelling(units: UnitsMap, spelling: string, id: string): string {
  const unit = units[id]!;
  const form = [...(unit.short ?? []), ...(unit.plural ?? [])].find((f) => f?.name === spelling);

  return form?.locale ?? "en";
}

/** The `count` items with the lowest hash: a stable choice that one more item barely moves. */
const lowestHashes = <T extends { spelling: string }>(items: T[], count: number) =>
  [...items].sort((a, b) => hash(a.spelling) - hash(b.spelling)).slice(0, count);

/** Every generated line of text, sorted and without repeats. */
export function generateTexts(): GeneratedText[] {
  const out: GeneratedText[] = [];
  const add = (text: string, lang = "en") => out.push({ text, lang });

  // Spellings of the map, by hash: three per unit, eight per language, a tenth of the multi-word and
  // dotted ones. Parsing costs about 2 ms a line, so the whole map does not fit in the run.
  const all = Object.entries(defaults).flatMap(([id, unit]) =>
    [...new Set(unitSpellings(id, unit))].map((spelling) => ({
      id,
      spelling,
      lang: localeOfSpelling(defaults, spelling, id),
    }))
  );
  const chosen = new Set([
    ...Object.keys(defaults).flatMap((id) =>
      lowestHashes(
        all.filter((one) => one.id === id),
        3
      )
    ),
    ...Object.keys(FOODS).flatMap((lang) =>
      lowestHashes(
        all.filter((one) => one.lang === lang),
        8
      )
    ),
    ...all.filter(({ spelling }) => /[\s.]/.test(spelling) && hash(spelling) % 10 === 0),
  ]);

  for (const { spelling, lang } of chosen) {
    const amount = AMOUNTS[hash(`${SEED}:${spelling}`) % AMOUNTS.length]!;

    add(`${amount} ${spelling} ${FOODS[lang] ?? FOODS.en}`, lang);
  }
  // Every amount shape before the units that decide how a comma reads.
  for (const unit of KEY_UNITS) for (const amount of AMOUNTS) add(`${amount} ${unit} Mehl`, "de");
  for (const amount of AMOUNTS) add(`${amount} eggs`);
  for (const amount of AMOUNTS) add(`${amount}g flour`);
  // Ranges with every separator and every language's range word, then mixed shaped ends.
  const ranges = family(SEED, "ranges");
  const seps = [
    ...DASHES.flatMap((d) => [d, ` ${d} `, ` ${d}`]),
    ...RANGE_WORDS.map((w) => ` ${w} `),
  ];

  for (const sep of seps) {
    for (const [from, to] of ranges.sample(RANGE_PAIRS, 3)) add(`${from}${sep}${to} g Mehl`, "de");
    const [from, to] = ranges.pick(RANGE_PAIRS);

    add(`${from}${sep}${to} eggs`);
  }
  for (const sep of ["-", " bis "]) {
    for (const [from, to] of RANGE_PAIRS) add(`${from}${sep}${to} EL Öl`, "de");
  }
  const words = family(SEED, "range words");

  for (const word of words.sample(RANGE_WORDS, 10)) add(`1 ${word} 2 ${word} 3 EL Öl`, "de");
  for (const word of words.sample(RANGE_WORDS, 10)) add(`1,000 ${word} 2 g Mehl`, "de");
  add("1 or 2 or 3 EL Öl");
  add("1 bis 2 bis 3 EL Öl", "de");
  // A multiplier sign after an amount, then every kind of character.
  const signs = family(SEED, "multiplier");
  const followers = [
    "400 g tins", "eggs", "Eier", "(400 g) tins", "-large eggs", "x2", "2", "à soupe", "éclair",
    ".", "ü", "Ö", "€", "#", "%", "/", "300", "g Mehl", "EL Öl", "L eggs", "M Eier", "g",
    "c. s. huile", "c. c. sel", "c. de café sucre", "c. à s. huile", "Large egg", "large eggs",
    "tbsp sugar", "Dose Tomaten", "l Wasser", "ml Wasser", "Liter Wasser", "L, eggs", "S eggs",
    "T-bone steaks", "cs aceite", "el bloem", "szt. jajka", "ст. л. масла",
  ]; // prettier-ignore

  for (const next of followers) {
    for (const sign of ["x", "X", "×"]) {
      add(
        `${signs.pick(["2", "1,5", "1/2", "2-3", "1 bis 2"])}${signs.pick(["", " "])}${sign} ${next}`
      );
    }
  }
  // A sign before a digit after a range, before a range word, and after a zero amount.
  for (const text of [
    "2-3 x 400 g tins",
    "1 bis 2 × 250 g Becher",
    "2 x à 200 g Schokolade",
    "2x à 400 g Tomaten",
    "2 x a 200 g tomate",
    "1-2 × bis 3 Eier",
    "0 x g Mehl",
    "0 x eggs",
    "00 × eggs",
  ]) {
    add(text);
  }
  // "c." and "fl. oz." as the units they are or the start of one, then words of four languages.
  const c = family(SEED, "c.");
  const cWords: Record<string, string[]> = {
    fr: ["à soupe", "à café", "à s. de sucre", "à c. de sel", "de farine", "à soupe de farine"],
    pt: ["de sopa", "de chá", "de açúcar", "colher", "de sopa de açúcar"],
    es: ["de azúcar", "de harina", "sopera", "de sopa", "de café", "de café molido"],
    it: ["di zucchero", "di farina", "di sale", "da tè"],
  };

  for (const [lang, cs] of Object.entries(cWords)) {
    for (const word of cs) add(`${c.pick(["1", "2", "1/2", "1,5"])} c. ${word}`, lang);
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
  const markers = family(SEED, "list markers");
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
    for (const body of markers.sample(bodies, 2)) add(`${marker}${body}`);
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
  ]) {
    add(text);
  }
  const seen = new Set<string>();

  return out
    .filter(({ text }) => !seen.has(text) && seen.add(text))
    .sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
}

/** The parser's own size units' spellings, which are never a unit unless the map spells one. */
export const SIZE_WORDS = ["large", "lg", "lg.", "medium", "md", "md.", "med", "med.", "small", "sm", "sm."]; // prettier-ignore

/** Lines with a size after their amount, apart from `generateTexts` so its lists stay as they are. */
export function generateSizeTexts(): GeneratedText[] {
  const sizes = family(SEED, "sizes");
  const amounts = ["2", "1,5", "1/2", "2-3", "1 bis 2", "1,000", "2 x", "2×"];
  const followers = ["eggs", "Eier", "cans tomatoes", "tbsp oil", "pinch salt", "splash milk", "(15 oz) can tomatoes", "onion, chopped"]; // prettier-ignore
  const texts = [
    ...SIZE_WORDS.flatMap((word) => [word, word[0]!.toUpperCase() + word.slice(1)]).flatMap(
      (size) => sizes.sample(followers, 3).map((next) => `${sizes.pick(amounts)} ${size} ${next}`)
    ),
    "large eggs", "Large eggs:", "eggs 2 large", "2large eggs", "2-3large eggs", "1 medium-large onion",
    "1 x-large egg", "2 large", "1 large pinch salt", "2 small splashes milk", "1 LARGE egg",
  ]; // prettier-ignore

  return [...new Set(texts)].map((text) => ({ text, lang: "en" }));
}

const NAMES = [
  "g Mehl", "EL Öl", "-1,500 g Mehl", "- 2 EL Öl", "bis 2 EL Öl", "– 2 cups milk", "to 2 cups milk",
  "à 2 c. à s. huile", "cups flour", "n. B. Salz", "c. à s. huile", "Dose Tomaten", "gram of flour",
  "g of Mehl", "EL TL Salz", "kg", "cup 2% milk", "tbsp. butter", "g #foo", "Fl. Wein", "lt Milch",
  "x Eier", "1,000 g Mehl", "-1.500 g Mehl", "Mehl", "flour", "# Sauce", "EL", "- 1 g", "-2EL Öl",
  "tot 2 el bloem", "bis 1,5 kg Mehl", "Salz\nPfeffer", "(14-oz) can tomatoes", "-500g Mehl",
  "-2,5 g Mehl", "bis 1.250 kg Mehl", "-1,5 EL Öl", "à 0,5 l lait",
]; // prettier-ignore

/** Stored lines as an older release wrote them: names with a unit or a range's remnant at the
 * front, under every shape of stored amount, including one below the remnant's number. */
export function generateStored(): GeneratedStored[] {
  const out: GeneratedStored[] = [];
  const amounts = family(SEED, "stored");
  const shapes = [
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

  for (const name of NAMES) {
    out.push({ amount: 1, unit: null, name });
    for (const amount of amounts.sample(shapes, 2)) out.push({ amount, unit: null, name });
  }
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
    "large",
    "Large",
    "lg.",
    "MED",
    "sm",
  ]) {
    for (const name of ["Mehl", "Salz", "EL Mehl"]) out.push({ amount: 2, unit, name });
  }
  out.push({ amount: 2, amountMax: 3, unit: "Large", name: "eggs" });
  out.push({ amount: 1, unit: "large", name: "pinch salt" });
  // A unit spelling of the map at the front of a name, one in a hundred by hash.
  const spellings = Object.entries(defaults).flatMap(([id, unit]) => [
    ...new Set(unitSpellings(id, unit)),
  ]);

  for (const spelling of spellings.filter((one) => hash(one) % 100 === 0)) {
    out.push({ amount: 1, unit: null, name: `${spelling} Mehl` });
    out.push({ amount: null, unit: null, name: `${spelling} Salz` });
  }
  out.push({ amount: 1, amountMax: 2, unit: null, name: "EL Öl" });

  return out;
}

/** Lines whose leading amount shows a comma or a dot decimal. */
const SHOWN: Readonly<Record<"comma" | "dot", readonly string[]>> = {
  comma: ["0,5 l Milch", "1,5 kg Mehl", "2,25 EL Öl", "0,125 l Sahne", "1,5-2 kg Kartoffeln"],
  dot: [
    "0.5 l milk", "1.5 tsp salt", "2.25 cups flour", "0.125 l cream", "1.5-2 kg potatoes",
    "½ bis 1.5 kg Mehl", "1 1/2 to 2.25 cups flour", "Mehl Type 1.05", "Salz (0.5 TL)",
    "# Für 2.5 Portionen", "1.125 eggs", "Mehl Type 1.2345",
  ],
}; // prettier-ignore

/** Comma decimals inside a name, a heading or parentheses, which show nothing. */
const HIDDEN = ["Mehl Type 1,5", "Salz (0,5 TL)", "# Für 2,5 Portionen", "Für 2,5 Portionen:"];

/** Amounts a comma-decimal list reads otherwise: a dot thousand, a comma before three digits. */
const THOUSANDS = [
  "1.000 g Mehl", "1.250 ml Wasser", "1,125 kg Mehl", "500-1.000 g Zucker", "1.000-1.500 g Mehl",
  "1.000 × M Eier", "1.000 (bio) Eier", "2,500 Eier", "1,250 bis 1,500 kg Kartoffeln",
]; // prettier-ignore

/** A number anywhere in a text that could show a decimal mark, or a dot but a thousand's ("1.125"):
 * generated lines without one are the lists' other lines. */
const MAY_SHOW_MARK = /(?:^|\D)(?:0[.,]\d|\d*[.,]\d\d?(?!\d))|\.(?!\d\d0(?!\d))\d/;

/** 160 lists of 2 to 12 lines, a quarter each showing a comma decimal, a dot one, both and neither,
 * each with a line written as a thousand and one hiding a comma decimal. */
export function generateLists() {
  const others = generateTexts()
    .map(({ text }) => text)
    .filter((text) => !MAY_SHOW_MARK.test(text) && withoutListMarkers([text])[0] === text);
  const lists = family(SEED, "lists");
  const kinds = ["comma", "dot", "both", "neither"] as const;
  const sizes = Array.from({ length: 11 }, (_, i) => i + 2);

  return Array.from({ length: 160 }, (_, at) => {
    const shows = kinds[at % kinds.length]!;
    const shown = {
      comma: [lists.pick(SHOWN.comma)],
      dot: [lists.pick(SHOWN.dot)],
      both: [lists.pick(SHOWN.comma), lists.pick(SHOWN.dot)],
      neither: [],
    }[shows];
    const fixed = [...shown, lists.pick(THOUSANDS), lists.pick(HIDDEN)];
    const size = Math.max(lists.pick(sizes), fixed.length);
    const lines = [...fixed, ...lists.sample(others, size - fixed.length)];

    // Shuffled, so a list's evidence is anywhere in it.
    for (let i = lines.length - 1; i > 0; i--) {
      const j = lists.pick(sizes.slice(0, i + 1)) - 2;

      [lines[i], lines[j]] = [lines[j]!, lines[i]!];
    }

    return { shows, lines };
  });
}
