import type { Ingredient, ParseIngredientOptions } from "parse-ingredient";
import { defaultOptions, parseIngredient, unitsOfMeasure } from "parse-ingredient";

import type { FlatUnitsMap, UnitsMap } from "@norish/config/zod/server-config";
import type { MeasurementSystem } from "@norish/shared/contracts";
import defaultIngredientWords from "@norish/config/ingredient-words.default.json" with { type: "json" };

import type { LineLanguage } from "./line-languages";
import type { MultiWordUnit } from "./unit-localization";
import { isHeadingText, lineNamesNoFood } from "./ingredient-text";
import { GROUP_MARKS, lineLanguageOf, ONE_LANGUAGE_SPELLINGS } from "./line-languages";
import { RANGE_WORDS_BY_LANGUAGE } from "./range-words";
import { VAGUE_UNITS } from "./spelling-keys";
import {
  collectMultiWordUnits,
  findLeadingUnit,
  flattenForLibrary,
  foldUnitWord,
  normalizeUnit,
  unitSpellings,
  VULGAR_FRACTIONS,
} from "./unit-localization";
import { resolveUnit } from "./units";

/** A recipe line as it is stored. A heading is `name: "# Title"`. */
export interface IngredientLine {
  amount: number | null;
  /** The upper end of a range ("1-2 EL"), above `amount`; null for one amount. */
  amountMax: number | null;
  /** A unit id of the units map, or the word as written when the map doesn't know it. */
  unit: string | null;
  name: string;
}

interface ParsedText {
  quantity: number | null;
  amountMax: number | null;
  unitOfMeasure: string | null;
  description: string;
  isGroupHeader: boolean;
}

/**
 * The line's name, a source's own heading ("For the sauce:", "## SAUCE") in the "# Title" form. A
 * flagged line with a colon or comma before its end still names a food ("For serving: ice cream").
 */
function headingOrName({ description, isGroupHeader, quantity }: ParsedText): string {
  const isHeading =
    description.startsWith("#") ||
    (isGroupHeader && quantity == null && !/[:,]./.test(description));

  return isHeading ? `# ${description.replace(/^#+/, "").replace(/:$/, "").trim()}` : description;
}

function toLine(parsed: ParsedText, units: UnitsMap): IngredientLine {
  return {
    amount: parsed.quantity ?? null,
    amountMax: rangeTop(parsed.quantity, parsed.amountMax),
    unit: storedUnit(parsed.unitOfMeasure, units),
    name: headingOrName(parsed),
  };
}

/** A unit word as stored: the map's id, then the parser's id when the map has it, else the word. */
export function storedUnit(word: string | null | undefined, units: UnitsMap): string | null {
  const unit = (word && normalizeUnit(word, units)) || null;

  if (!unit || Object.hasOwn(units, unit)) return unit;
  const id = libraryUnitId(unit);

  return id && Object.hasOwn(units, id) ? id : unit;
}

/** Every spelling the parser itself knows a unit by, with the parser's id for it. */
const LIBRARY_UNIT_WORDS: ReadonlyArray<readonly [id: string, word: string]> = Object.entries(
  unitsOfMeasure
).flatMap(([id, { short, plural, alternates }]) =>
  [id, short, plural, ...(alternates ?? [])].map((word) => [id, word] as const)
);

/** The parser's id by folded spelling; the first unit to claim a spelling keeps it. */
const LIBRARY_ID_BY_WORD = LIBRARY_UNIT_WORDS.reduce((byWord, [id, word]) => {
  const folded = foldUnitWord(word);

  return byWord.has(folded) ? byWord : byWord.set(folded, id);
}, new Map<string, string>());

/** Every spelling the parser itself knows a unit by, for tests that walk them. */
export function libraryUnitWords(): ReadonlyArray<readonly [id: string, word: string]> {
  return LIBRARY_UNIT_WORDS;
}

/** A list's lines as stored lines, with the list-wide rules (list markers) applied. The lines vote
 * for a language; `hint` ("de", "pt-BR") is read where none wins. */
export function parseIngredientLines(
  lines: string | readonly string[],
  units: UnitsMap,
  hint?: string | null
): IngredientLine[] {
  const texts = [lines].flat();

  return readLines(texts, units, voteLanguage(texts, units).language ?? lineLanguageOf(hint));
}

function readLines(
  texts: readonly string[],
  units: UnitsMap,
  language: LineLanguage | null
): IngredientLine[] {
  const read = unitsIn(units, language);

  return parseTexts(texts, read, language).map((parsed) =>
    // A "#" line is a heading as written, a number in its title too ("# Teig 2").
    parsed.text.startsWith("#")
      ? {
          amount: null,
          amountMax: null,
          unit: null,
          name: headingOrName({ ...parsed, description: parsed.text }),
        }
      : toLine(parsed, read)
  );
}

/** The lead in lines a language needs over every other to win a list's vote. */
export const LANGUAGE_LEAD = 2;

/** A list's vote: each line counts once for every language its words belong to, and a language
 * wins with `LANGUAGE_LEAD` lines over every other; null where none does. */
export function voteLanguage(
  lines: string | readonly string[],
  units: UnitsMap
): { language: LineLanguage | null; counts: Partial<Record<LineLanguage, number>> } {
  const counts: Partial<Record<LineLanguage, number>> = {};
  const texts = withoutListMarkers([lines].flat().flatMap((line) => line.split(/\r?\n/)));

  for (const text of texts) {
    for (const language of lineEvidence(text, units))
      counts[language] = (counts[language] ?? 0) + 1;
  }
  const [first, second] = (Object.entries(counts) as [LineLanguage, number][]).sort(
    (a, b) => b[1] - a[1]
  );

  return {
    language: first && first[1] - (second?.[1] ?? 0) >= LANGUAGE_LEAD ? first[0] : null,
    counts,
  };
}

/** The languages a line's words belong to: its range word, the unit after its amount, and its
 * size and "approximately" words. */
function lineEvidence(text: string, units: UnitsMap): Set<LineLanguage> {
  const found = new Set<LineLanguage>();
  const lead = LEADING_AMOUNTS.exec(text);

  for (const language of RANGE_WORD_LANGUAGES.get(lead?.[1]?.toLowerCase() ?? "") ?? []) {
    found.add(language);
  }
  const words = text
    .slice(lead?.[0].length ?? 0)
    .trim()
    .split(/\s+/)
    .map(foldUnitWord);
  let longest = 0;
  let languages: ReadonlySet<LineLanguage> = new Set();

  for (const spelling of spellingLanguages(units).get(words[0] ?? "") ?? []) {
    const size = spelling.words.length;

    if (size < longest || spelling.words.some((word, at) => word !== words[at])) continue;
    languages =
      size > longest ? spelling.languages : new Set([...languages, ...spelling.languages]);
    longest = size;
  }
  for (const language of languages) found.add(language);
  for (const word of text.toLowerCase().split(/\s+/)) {
    for (const language of WORD_LANGUAGES.get(word.replace(/^\(/, "").replace(/[),;:]$/, "")) ??
      []) {
      found.add(language);
    }
  }

  return found;
}

/** Each language's size and "approximately" words of two letters or more, by word. */
const WORD_LANGUAGES = Object.entries(defaultIngredientWords).reduce(
  (byWord, [language, words]) => {
    const lineLanguage = lineLanguageOf(language);

    for (const word of [...words.sizes, ...words.approximately]) {
      if (!lineLanguage || !/\p{L}.*\p{L}/u.test(word)) continue;
      byWord.set(
        word.toLowerCase(),
        new Set([...(byWord.get(word.toLowerCase()) ?? []), lineLanguage])
      );
    }

    return byWord;
  },
  new Map<string, ReadonlySet<LineLanguage>>()
);

/** Each range word's languages. */
const RANGE_WORD_LANGUAGES = Object.entries(RANGE_WORDS_BY_LANGUAGE).reduce(
  (byWord, [language, words]) => {
    const lineLanguage = lineLanguageOf(language);

    for (const word of words) {
      if (lineLanguage) byWord.set(word, new Set([...(byWord.get(word) ?? []), lineLanguage]));
    }

    return byWord;
  },
  new Map<string, ReadonlySet<LineLanguage>>()
);

type SpellingLanguages = ReadonlyMap<
  string,
  ReadonlyArray<{ words: readonly string[]; languages: ReadonlySet<LineLanguage> }>
>;

const spellingLanguagesByMap = new WeakMap<UnitsMap, SpellingLanguages>();

/** The units map's unit names with the languages it lists them for, and the parser's own English
 * words, by their first folded word. */
function spellingLanguages(units: UnitsMap): SpellingLanguages {
  const known = spellingLanguagesByMap.get(units);

  if (known) return known;
  const bySpelling = new Map<string, Set<LineLanguage>>();
  const add = (spelling: string, language: LineLanguage | null) => {
    const folded = spelling.trim().split(/\s+/).map(foldUnitWord).join(" ");

    if (folded && language)
      bySpelling.set(folded, (bySpelling.get(folded) ?? new Set()).add(language));
  };

  for (const unit of Object.values(units)) {
    for (const form of [...(unit.short ?? []), ...(unit.plural ?? [])]) {
      if (form?.name) add(form.name, lineLanguageOf(form.locale));
    }
  }
  for (const [, word] of LIBRARY_UNIT_WORDS) add(word, "en");
  const byFirst = new Map<string, { words: string[]; languages: ReadonlySet<LineLanguage> }[]>();

  for (const [spelling, languages] of bySpelling) {
    const words = spelling.split(" ");

    byFirst.set(words[0]!, [...(byFirst.get(words[0]!) ?? []), { words, languages }]);
  }
  spellingLanguagesByMap.set(units, byFirst);

  return byFirst;
}

const unitsInByMap = new WeakMap<UnitsMap, Map<LineLanguage, UnitsMap>>();

/** The units map with the spellings that hold in `language` only. */
function unitsIn(units: UnitsMap, language: LineLanguage | null): UnitsMap {
  const extra = language && ONE_LANGUAGE_SPELLINGS[language]?.units;

  if (!language || !extra) return units;
  const known = unitsInByMap.get(units) ?? unitsInByMap.set(units, new Map()).get(units)!;

  return (
    known.get(language) ??
    known
      .set(language, {
        ...units,
        ...Object.fromEntries(
          Object.entries(extra)
            .filter(([id]) => Object.hasOwn(units, id))
            .map(([id, spellings]) => [
              id,
              { ...units[id]!, alternates: [...(units[id]!.alternates ?? []), ...spellings] },
            ])
        ),
      })
      .get(language)!
  );
}

/** A range's upper amount as stored: only above a lower one, else null (one amount). */
export function rangeTop(
  amount: number | null | undefined,
  amountMax: number | null | undefined
): number | null {
  return amount != null && amountMax != null && amountMax > amount ? amountMax : null;
}

/** A parsed line as a recipe's ingredient, in `systemUsed` at `order`. */
export function recipeIngredientOf(
  line: Pick<IngredientLine, "amount" | "unit" | "name"> & { amountMax?: number | null },
  systemUsed: MeasurementSystem,
  order: number
) {
  return {
    ingredientId: null,
    ingredientName: line.name,
    amount: line.amount,
    amountMax: rangeTop(line.amount, line.amountMax),
    unit: line.unit,
    systemUsed,
    order,
  };
}

/** One line of text as a stored line, read in `language` where one is given; null for a blank one. */
export function parseIngredientLine(
  text: string,
  units: UnitsMap,
  language?: string | null
): IngredientLine | null {
  return readLines([text], units, lineLanguageOf(language))[0] ?? null;
}

/** A grocery as text reads it: one amount, a range's upper one. */
export type GroceryLine = Omit<IngredientLine, "amountMax">;

/** One line of text as a grocery: a recipe line's parse, but its name is never a heading and a
 * range buys its upper amount. */
export function parseGroceryLine(
  text: string,
  units: UnitsMap,
  language?: string | null
): GroceryLine | null {
  const read = unitsIn(units, lineLanguageOf(language));
  const [parsed] = parseTexts([text], read, lineLanguageOf(language));

  if (!parsed) return null;
  const { amount, amountMax, unit } = toLine(parsed, read);

  return { amount: amountMax ?? amount, unit, name: parsed.description };
}

/** Text edited from `line`: where the parse finds no unit and the name opens with the line's unit,
 * as its id, a spelling of it or the unknown word itself, the unit stays the line's. */
export function parseEditedGroceryLine(
  text: string,
  line: { unit: string | null; name: string | null } | undefined,
  units: UnitsMap,
  language?: string | null
): GroceryLine | null {
  const parsed = parseGroceryLine(text, units, language);

  if (!parsed || parsed.unit != null) return parsed;
  const kept = keptUnit(parsed.name, line?.unit, units);

  return kept
    ? { ...parsed, unit: kept.unit, name: kept.rest || line?.name || parsed.name }
    : parsed;
}

/** An edited row's stored unit, where its unit-less text opens with that unit as its id, any
 * spelling of it or the unknown word itself, compared word by word; the rest is the name. */
export function keptUnit(
  text: string,
  storedLineUnit: string | null | undefined,
  units: UnitsMap
): { unit: string; rest: string } | null {
  if (!storedLineUnit) return null;
  const unit = storedUnit(storedLineUnit, units)!;
  const front = unitsAtFront(text, units, [[unit, storedLineUnit]]);

  if (!front.words || front.ids.some((id) => id !== unit)) return null;

  return { unit, rest: text.trim().split(/\s+/).slice(front.words).join(" ") };
}

/** A line as an older release may have stored it: its unit in its name, or an old unit id. A
 * `numeric` column reads its amount as a string ("1.000"). */
type StoredLine = Pick<IngredientLine, "unit" | "name"> & {
  amount: number | string | null;
  amountMax?: number | null;
};

/**
 * A line an older release stored, as this release stores it: a unit at the front of the name moves
 * to the unit, an old unit id to today's; anything the split doesn't prove is left as it is.
 */
export function fromOlderRelease<L extends StoredLine>(line: L, units: UnitsMap): L {
  const { unit, name } = line;
  // A numeric column reads as a string ("1.000"); anything that isn't a number is left alone.
  const amount = line.amount == null ? null : Number(String(line.amount).trim() || NaN);

  // A range is stored only by this release; a non-numeric amount is left alone.
  if (
    (amount != null && !Number.isFinite(amount)) ||
    line.amountMax != null ||
    isHeadingText(name) ||
    /[\r\n]/.test(name)
  ) {
    return line;
  }
  if (unit) {
    const id = unitFromOlderRelease(unit, units);

    return id === unit ? line : { ...line, unit: id };
  }
  const read =
    amount != null ? unitFromParse(line, amount, units) : vagueUnitFromParse(line, units);

  return read &&
    lineNamesNoFood({ text: name, amount }) === lineNamesNoFood({ text: read.name, amount })
    ? read
    : line;
}

/** A stored unit as this release stores it: an old id or word (`el`, "EL") as the map's id, where
 * it measures what it measured before; any other unit as it is. */
export function unitFromOlderRelease(unit: string | null, units: UnitsMap): string | null {
  if (!unit) return unit;
  const id = storedUnit(unit, units);
  const before = resolveUnit(unit);

  return id && Object.hasOwn(units, id) && (!before || resolveUnit(id)?.id === before.id)
    ? id
    : unit;
}

/**
 * The food of a stored name written as [range remnant][unit words][ "of"][food], where the unit
 * words read as `unit` and the food is the parse's; null for any other shape.
 */
function foodAfterUnit(
  name: string,
  { unit, food, range }: { unit: string; food: string; range: boolean },
  units: UnitsMap
): string | null {
  const text = name.trim();
  const remnant = RANGE_REMNANT.exec(` ${text}`);

  if (!!remnant !== range) return null;
  const rest = remnant ? text.slice(remnant[0].length - 1) : text;
  const words = [...rest.matchAll(/\S+/g)];
  const bareWord = (word: string) => {
    const chars = [...word];
    let start = 0;
    let end = chars.length;

    while (start < end && /\p{P}/u.test(chars[start]!)) start++;
    while (end > start && /\p{P}/u.test(chars[end - 1]!)) end--;

    return chars.slice(start, end).join("");
  };
  const isOf = (at: number) => /^of$/i.test(bareWord(words[at]?.[0] ?? ""));
  const isUnitWord = (word: string) => Object.hasOwn(units, normalizeUnit(word, units));
  // The food starts with a letter or "(", holds a letter, and not another unit word ("EL TL Salz").
  const same = (at: number) => {
    const own = rest.slice(words[at]!.index).trim();
    const first = words[at]![0];

    return /^[\p{L}(]/u.test(own) &&
      /\p{L}/u.test(own) &&
      !isUnitWord(first) &&
      !isUnitWord(bareWord(first)) &&
      collapsed(own) === collapsed(food)
      ? own
      : null;
  };

  if (unitsAtFront(rest, units).ids.some((id) => id !== unit)) return null;

  for (let count = 1; count < words.length; count++) {
    const written = words
      .slice(0, count)
      .map(([word]) => word)
      .join(" ");

    if (written !== unit && storedUnit(written, units) !== unit) continue;
    if (!isOf(count)) return same(count);

    // One "of", then a food that is neither empty nor another "of".
    return count + 1 < words.length && !isOf(count + 1) ? same(count + 1) : null;
  }

  return null;
}

/** The units whose longest spelling (in the map, or one of `extra`) opens `text`, compared word by
 * word, and how many words that spelling has. */
function unitsAtFront(
  text: string,
  units: UnitsMap,
  extra: ReadonlyArray<readonly [id: string, spelling: string]> = []
): { ids: string[]; words: number } {
  const words = text.trim().split(/\s+/).map(foldUnitWord);
  const spellings = Object.entries(units).flatMap(([id, unit]) =>
    unitSpellings(id, unit).map((spelling) => [id, spelling] as const)
  );
  let longest = 0;
  let ids: string[] = [];

  for (const [id, spelling] of [...spellings, ...extra]) {
    const parts = spelling.trim().split(/\s+/);

    if (
      parts.length < longest ||
      parts.length > words.length ||
      parts.some((part, at) => foldUnitWord(part) !== words[at])
    ) {
      continue;
    }
    ids = parts.length > longest ? [id] : [...ids, id];
    longest = parts.length;
  }

  return { ids, words: longest };
}

const collapsed = (text: string) => withDecimalPoints(text).replace(/\s+/g, " ").trim();

/** "1 | – | EL Austernsauce": the parse of amount and name, where the name splits as written. */
function unitFromParse<L extends StoredLine>(line: L, amount: number, units: UnitsMap): L | null {
  const read = olderParse(`${amount} ${line.name}`, units);

  if (!read?.unit || read.amount !== amount || !Object.hasOwn(units, read.unit)) return null;
  const name = foodAfterUnit(
    line.name,
    { unit: read.unit, food: read.name, range: read.amountMax != null },
    units
  );

  return name ? { ...line, amountMax: read.amountMax, unit: read.unit, name } : null;
}

/** "n. B. Salz": a unit that needs no amount, at the front of a line that has none. */
function vagueUnitFromParse<L extends StoredLine>(line: L, units: UnitsMap): L | null {
  const read = olderParse(line.name, units);

  if (
    !read?.unit ||
    read.amount != null ||
    !VAGUE_UNITS.has(read.unit) ||
    !Object.hasOwn(units, read.unit) ||
    AMOUNT_AT_START.test(line.name) ||
    isHeadingText(read.name)
  ) {
    return null;
  }
  const name = foodAfterUnit(line.name, { unit: read.unit, food: read.name, range: false }, units);

  return name ? { ...line, unit: read.unit, name } : null;
}

/** One text as an older release stored it: no multiplier sign or comma thousand. */
function olderParse(text: string, units: UnitsMap): IngredientLine | null {
  const [parsed] = parseTexts([text], units, null, true);

  return parsed ? toLine(parsed, units) : null;
}

/** The parser's own id for a unit word the units map may not know ("qt" is "quart"), or null. */
export function libraryUnitId(word: string): string | null {
  return LIBRARY_ID_BY_WORD.get(foldUnitWord(word)) ?? null;
}

/** A one-word stand-in the parser reads as a multi-word unit name (#535). */
const UNIT_PLACEHOLDER = "norishmultiwordunit";

/** The line with a multi-word unit name collapsed into the placeholder, which the parser is
 * told is that unit; the name is put back after the parse. */
function withMultiWordUnitCollapsed(
  line: string,
  phrases: readonly MultiWordUnit[],
  flatUnits: FlatUnitsMap
): { line: string; units: FlatUnitsMap; unitText?: string } {
  const match = findLeadingUnit(line, phrases);
  const unit = match ? flatUnits[match.unitId] : undefined;

  if (!match || !unit) return { line, units: flatUnits };

  return {
    line: `${line.slice(0, match.start)}${UNIT_PLACEHOLDER}${line.slice(match.end)}`,
    units: {
      ...flatUnits,
      [match.unitId]: { ...unit, alternates: [...unit.alternates, UNIT_PLACEHOLDER] },
    },
    unitText: line.slice(match.start, match.end),
  };
}

/** Texts' lines, without their list markers, as the parser reads each one, with that text, in
 * `language` where one is given. An `older` line is read as an older release stored it: no
 * multiplier sign or thousands mark. */
function parseTexts(
  input: readonly string[],
  units: UnitsMap,
  language: LineLanguage | null,
  older = false
): (ParsedText & { text: string })[] {
  const lines = input.flatMap((line) => line.split(/\r?\n/));

  // Flatten locale-aware units for parse-ingredient library
  const flatUnits = flattenForLibrary(units);
  const multiWordUnits = collectMultiWordUnits(units);
  // In a language, only its range words join amounts and its other-language spellings are no unit.
  const options: Partial<ParseIngredientOptions> = language
    ? {
        ignoreUOMs: [...(ONE_LANGUAGE_SPELLINGS[language]?.notUnits ?? [])],
        rangeSeparators: defaultOptions.rangeSeparators.filter(
          (word) => typeof word === "string" && RANGE_WORDS_BY_LANGUAGE[language]?.includes(word)
        ),
      }
    : {};
  const parse = (text: string) => parseLine(text, flatUnits, multiWordUnits, options);
  // A map that spells a unit "x" reads "2 x" as that unit.
  const multiplier =
    !older && !["x", "×"].some((sign) => Object.hasOwn(units, normalizeUnit(sign, units)));

  return withoutListMarkers(lines).flatMap((written) => {
    if (!written) return [];
    // "2 x EL Öl" reads as "2 EL Öl", and "2-3x eggs" as "2-3 eggs".
    const text = multiplier ? written.replace(MULTIPLIER, "$1") : written;
    const range = parseLeadingRange(text, parse, !older && !language, language);

    return range
      ? [{ ...range, text }]
      : inThousands(text, parseSingleAmount(text, parse), !older && !language, language).map(
          (one) => ({
            ...one,
            amountMax: null,
            text,
          })
        );
  });
}

function parseSingleAmount(text: string, parse: (line: string) => Ingredient[]): Ingredient[] {
  const parsed = parse(text);
  const [only] = parsed;

  // A heading keeps its number: "INGREDIENTI per 12 persone:"
  return parsed.length === 1 &&
    only!.quantity == null &&
    !only!.unitOfMeasureID &&
    !text.endsWith(":")
    ? (withAmountInFront(text, parse) ?? parsed)
    : parsed;
}

/** A stand-in food after a text, so an amount or unit written alone parses as one. */
export const STAND_IN_FOOD = "norishstandinfood";

/** Strip a leading "A sep B" range and parse "B rest" as a single-amount line, so a range's
 * unit and name are always what its upper-amount line parses to alone. */
function parseLeadingRange(
  text: string,
  parse: (line: string) => Ingredient[],
  thousands: boolean,
  language: LineLanguage | null
): ParsedText | null {
  const candidate = text.replace(SLASH_NUMBERS, slashRange);
  const match = rangeOpener(language).exec(candidate);

  if (!match) return null;
  const [written, from = "", to = ""] = match;
  const rest = candidate.slice(written.length);
  const lower = amountOf(from, parse);

  // "1 or 2 or 3 EL Öl": the first amount, every other word as the name.
  if (TRAILING_WORD_RANGE.test(rest)) {
    return lower == null || candidate !== text
      ? null
      : {
          quantity: (language && thousandOf(from, language)) ?? lower,
          amountMax: null,
          unitOfMeasure: null,
          description: text.slice(from.length).trim(),
          isGroupHeader: false,
        };
  }
  const upper = amountOf(to, parse);

  if (lower == null || upper == null || upper <= lower) return null;

  const parsed = parse(`${to}${rest}`);
  const [only] = parsed;

  if (parsed.length !== 1 || only!.quantity !== upper) return null;
  // Thousands only when both ends are written as one ("1,000-1,500 g").
  const inThousands =
    thousands &&
    THOUSAND_UNITS.has(only!.unitOfMeasureID ?? "") &&
    [from, to].every((end) => COMMA_THOUSAND_END.test(end));
  // A language reads a whole thousand at either end ("1.000-1.500 g"), where the ends still rise.
  const [low, high] = [
    (language && thousandOf(from, language)) ?? lower,
    (language && thousandOf(to, language)) ?? upper,
  ];
  const [quantity, amountMax] = inThousands
    ? [Number(from.replace(",", "")), Number(to.replace(",", ""))]
    : low < high
      ? [low, high]
      : [lower, upper];

  return {
    quantity,
    amountMax,
    unitOfMeasure: only!.unitOfMeasure,
    description: only!.description,
    isGroupHeader: only!.isGroupHeader,
  };
}

/** One amount token's value through the module's own parse ("1 1/2" and "1,5" are 1.5). */
function amountOf(token: string, parse: (line: string) => Ingredient[]): number | null {
  if (token.replace(SLASH_NUMBERS, slashRange) !== token) return null;
  const [only, ...more] = parse(`${token} ${STAND_IN_FOOD}`);

  return more.length === 0 &&
    only?.quantity != null &&
    Number.isFinite(only.quantity) &&
    !only.unitOfMeasureID &&
    only.description === STAND_IN_FOOD
    ? only.quantity
    : null;
}

function parseLine(
  text: string,
  flatUnits: FlatUnitsMap,
  multiWordUnits: readonly MultiWordUnit[],
  options: Partial<ParseIngredientOptions>
): Ingredient[] {
  // Normalize comma decimals to periods (European format => US format)
  const normalizedLine = withDecimalPoints(text).replace(SLASH_NUMBERS, slashRange);
  const collapsed = withMultiWordUnitCollapsed(normalizedLine, multiWordUnits, flatUnits);

  // Parse with flattened units
  const parsed = parseIngredient(collapsed.line, {
    ...options,
    additionalUOMs: collapsed.units,
  });
  const restored = collapsed.unitText ? restoreUnitText(parsed, collapsed.unitText) : parsed;

  return restored.map((ingredient) => withEveryWord(ingredient, normalizedLine, text));
}

/** A whole leading amount "1,000" before its unit: the comma only, because the editors write
 * amounts with a dot. */
const COMMA_THOUSAND = /^([1-9]\d{0,2}),(\d{3})(?=\s*\p{L})/u;

/** A range's end written as a comma thousand. */
const COMMA_THOUSAND_END = /^[1-9]\d{0,2},\d{3}$/;

/** The units a comma thousand is read in; in any other it stays a decimal ("1,250 kg"). */
const THOUSAND_UNITS = new Set(["gram", "milliliter", "milligram"]);

/** A whole thousand as `language` writes one: "1,000" where the comma groups, "1.000" where the
 * dot does, ending in 0, which the editors' dot decimals never do ("1.125" stays 1.125). */
function thousandOf(token: string, language: LineLanguage): number | null {
  const group = GROUP_MARKS[language];
  const match =
    group === ","
      ? /^([1-9]\d{0,2}),(\d{3})$/.exec(token)
      : group === "."
        ? /^([1-9]\d{0,2})\.(\d\d0)$/.exec(token)
        : null;

  return match ? Number(`${match[1]}${match[2]}`) : null;
}

/** A leading amount written with one thousands mark, before a letter. */
const MARKED_THOUSAND = /^([1-9]\d{0,2}[.,]\d{3})(?=\s*\p{L})/u;

/** A single-amount parse with a thousand at the text's front read as one: a comma thousand before
 * gram, milliliter or milligram, or in a language, the thousand it writes before any unit. */
function inThousands(
  text: string,
  parsed: Ingredient[],
  thousands: boolean,
  language: LineLanguage | null
): Ingredient[] {
  const [only] = parsed;

  if (language) {
    const match = MARKED_THOUSAND.exec(text);
    const value = match && thousandOf(match[1]!, language);

    return value != null &&
      parsed.length === 1 &&
      only!.quantity === Number(match![1]!.replace(",", ".")) &&
      !RANGE_WORD_AFTER.test(text.slice(match![0].length))
      ? [{ ...only!, quantity: value }]
      : parsed;
  }
  const match = COMMA_THOUSAND.exec(text);

  return thousands &&
    match &&
    parsed.length === 1 &&
    THOUSAND_UNITS.has(only!.unitOfMeasureID ?? "") &&
    only!.quantity === Number(`${match[1]}.${match[2]}`) &&
    !RANGE_WORD_AFTER.test(text.slice(match[0].length))
    ? [{ ...only!, quantity: Number(`${match[1]}${match[2]}`) }]
    : parsed;
}

/** List markers a pasted line opens with ("• 2 uova", "•⚫3 peperoni"): layout, not words. */
const LIST_MARKER = /^(?:[•●○◦▪■□◆◇‣⁃∙·⚫*–—-]\s*)+/u;

/**
 * The lines without the list markers they open with. Where a list's lines carry markers, an export
 * that turned some into "." (".80 g di Pecorino" beside "•2 uova") marks with "." before a digit too.
 */
export function withoutListMarkers(lines: readonly string[]): string[] {
  const listed = lines.some((line) => LIST_MARKER.test(line.trim()));

  return lines.map((line) => {
    const text = line.trim();
    const unmarked = text.replace(LIST_MARKER, "");

    return listed && unmarked === text ? text.replace(/^\.(?=\d)/, "") : unmarked;
  });
}

const escapeRegExp = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every language's range words (longest first), requiring whitespace on both sides. */
const RANGE_WORDS = [
  ...new Set(
    Object.values(RANGE_WORDS_BY_LANGUAGE)
      .flat()
      .filter((word) => /\p{L}/u.test(word))
  ),
].sort((a, b) => b.length - a.length);

/** Dash-like characters and tildes joining two leading amounts into a range. */
const RANGE_DASH_SEP = "\\s*[-\\u2010-\\u2014\\u2212~\\u301C]\\s*";

/** Language range words joining two leading amounts, with whitespace on both sides. */
const RANGE_WORD_SEP = `\\s+(?:${RANGE_WORDS.map(escapeRegExp).join("|")})\\s+`;

/** One amount token: mixed number, fraction, decimal (dot or comma), integer or vulgar fraction. */
const VULGAR_FRACTION = `[${VULGAR_FRACTIONS}]`;
const AMOUNT = `(?:\\d+\\s+\\d+/\\d+|\\d+\\s*${VULGAR_FRACTION}|\\d+/\\d+|\\d+[.,]\\d+|\\.\\d+|\\d+|${VULGAR_FRACTION})`;

/** Leading "A sep B" followed by optional whitespace and a letter or "(". */
const RANGE_OPENER = new RegExp(
  `^(${AMOUNT})(?:${RANGE_DASH_SEP}|${RANGE_WORD_SEP})(${AMOUNT})(?=\\s*[\\p{L}(])`,
  "iu"
);

const rangeOpeners = new Map<LineLanguage, RegExp>();

/** `RANGE_OPENER` with only `language`'s range words. */
function rangeOpener(language: LineLanguage | null): RegExp {
  if (!language) return RANGE_OPENER;
  const words = (RANGE_WORDS_BY_LANGUAGE[language] ?? []).filter((word) => /\p{L}/u.test(word));
  const sep = words.length
    ? `${RANGE_DASH_SEP}|\\s+(?:${words.map(escapeRegExp).join("|")})\\s+`
    : RANGE_DASH_SEP;

  return (
    rangeOpeners.get(language) ??
    rangeOpeners
      .set(language, new RegExp(`^(${AMOUNT})(?:${sep})(${AMOUNT})(?=\\s*[\\p{L}(])`, "iu"))
      .get(language)!
  );
}

/** A line's leading amount or range, with the range word joining one, and a multiplier sign. */
const LEADING_AMOUNTS = new RegExp(
  `^${AMOUNT}(?:(?:${RANGE_DASH_SEP}|\\s+(${RANGE_WORDS.map(escapeRegExp).join("|")})\\s+)${AMOUNT})?\\s*(?:[x×](?=\\s))?`,
  "iu"
);

/** A range word right after a leading amount ("1,000 bis 2 g"). */
const RANGE_WORD_AFTER = new RegExp(`^${RANGE_WORD_SEP}`, "iu");

/** A third amount joined by a range word right after B ("1 bis 2 bis 3 EL Öl"). */
const TRAILING_WORD_RANGE = new RegExp(`^${RANGE_WORD_SEP}${AMOUNT}`, "iu");

/** "2x eggs", "2 × (400 g) tins": a non-zero amount, then a multiplier sign that is no part of the
 * food. Before a digit, a range ("2 x à 200 g") or a single letter ("2 x L eggs") it stays. */
const MULTIPLIER = new RegExp(
  `^(?!(?:0+(?:[.,]0+)?|[.,]0+)(?![\\d.,${VULGAR_FRACTIONS}]))(${AMOUNT}(?:(?:${RANGE_DASH_SEP}|${RANGE_WORD_SEP})${AMOUNT})?) ?[x×](?=\\s+[\\p{L}(])(?!\\s+\\p{L}(?!\\p{L}))(?!${RANGE_WORD_SEP}${AMOUNT})`,
  "iu"
);

/** A range's remnant at the front of a stored name, after a space: " -2 ", " bis 2 ". */
const RANGE_REMNANT = new RegExp(`^(?:${RANGE_DASH_SEP}|${RANGE_WORD_SEP})${AMOUNT}\\s+`, "iu");

/** "a/b" as a line's amount: a fraction, or a range written with a slash ("10/15 pomodorini"). */
const SLASH_NUMBERS = /^(\d+)\/(\d+)(?![\d/])/;

/** The denominators a recipe writes a fraction with; any other "a/b", or one over 1, is a range. */
const FRACTION_DENOMINATORS = new Set([2, 3, 4, 6, 8, 16]);

function slashRange(fraction: string, from: string, to: string): string {
  return FRACTION_DENOMINATORS.has(Number(to)) && Number(from) < Number(to)
    ? fraction
    : `${from}-${to}`;
}

/** An amount written as one word mid-line: "400", "400g", "1,5", "2-3", "½"; never zero ("farina 00"). */
const MID_LINE_AMOUNT = new RegExp(
  `^(?!0+(?:[.,]0+)?$)(?:\\d+(?:[.,/]\\d+)?(?:[-–]\\d+)?\\p{L}*|${VULGAR_FRACTION})$`,
  "u"
);

/** "patate 400 g lesse" as "400 g patate lesse": parse-ingredient reads an amount only at a line's ends.
 * The amount moves with its unit word, unless glued to one ("150g"); one in brackets stays. */
function withAmountInFront(
  text: string,
  parse: (line: string) => Ingredient[]
): Ingredient[] | null {
  const tokens = text.split(/\s+/);
  let depth = 0;
  const at = tokens.findIndex((token, index) => {
    const outside = depth === 0 && !/[([]/.test(token);

    depth += (token.match(/[([]/g)?.length ?? 0) - (token.match(/[)\]]/g)?.length ?? 0);

    return index > 0 && outside && MID_LINE_AMOUNT.test(token);
  });

  if (at < 1) return null;

  const moved = (count: number) =>
    [...tokens.slice(at, at + count), ...tokens.slice(0, at), ...tokens.slice(at + count)].join(
      " "
    );
  const withUnit = /\p{L}$/u.test(tokens[at]!) ? [] : parse(moved(2));

  return withUnit.length === 1 && withUnit[0]!.unitOfMeasureID ? withUnit : parse(moved(1));
}

/** A character an amount is written with: a digit or a vulgar fraction. */
const AMOUNT_CHAR = new RegExp(`[\\d${VULGAR_FRACTIONS}]`, "u");

/** A text that opens with an amount character, after any spaces. */
const AMOUNT_AT_START = new RegExp(`^\\s*${AMOUNT_CHAR.source}`, "u");

/** The parse with every word kept, and its amount, so the line still scales. parse-ingredient
 * drops a word after an amount at the end ("Scorsa di 1 limone") and reads a unit with no number. */
function withEveryWord(ingredient: Ingredient, line: string, text: string): Ingredient {
  const { quantity, unitOfMeasureID, description } = ingredient;

  // "farina 00" read as no flour; "Per decorare:" as the unit "for garnish" and the food ":"
  if ((quantity === 0 && !unitOfMeasureID) || !/[\p{L}\p{N}]/u.test(description)) {
    return asWritten(text);
  }
  // "0 to_taste Sale", as another app exported a vague amount
  if (quantity === 0) return { ...ingredient, quantity: null };
  if (quantity == null) {
    return !unitOfMeasureID || VAGUE_UNITS.has(unitOfMeasureID) ? ingredient : asWritten(text);
  }

  const lastWord = line.trimEnd().split(/\s+/).at(-1)!;
  const dropped =
    !unitOfMeasureID && !AMOUNT_CHAR.test(lastWord.at(-1)!) && !description.endsWith(lastWord);

  return dropped ? { ...ingredient, description: `${description} ${lastWord}` } : ingredient;
}

/** Comma decimals as periods, as the parser reads them. */
function withDecimalPoints(text: string): string {
  return text.replace(/(\d),(\d)/g, "$1.$2");
}

/** A line kept whole: no amount, no unit, its words as the food. */
function asWritten(text: string): Ingredient {
  return {
    quantity: null,
    quantity2: null,
    unitOfMeasureID: null,
    unitOfMeasure: null,
    description: text,
    isGroupHeader: text.endsWith(":"),
  };
}

/** Put the collapsed unit name back wherever the placeholder survived. */
function restoreUnitText(
  parsed: ReturnType<typeof parseIngredient>,
  unitText: string
): ReturnType<typeof parseIngredient> {
  return parsed.map((ingredient) => ({
    ...ingredient,
    unitOfMeasure: ingredient.unitOfMeasure?.replace(UNIT_PLACEHOLDER, unitText) ?? null,
    description: ingredient.description.replace(UNIT_PLACEHOLDER, unitText),
  }));
}
