import type { Ingredient } from "parse-ingredient";
import { parseIngredient, unitsOfMeasure } from "parse-ingredient";

import type { FlatUnitsMap, UnitsMap } from "@norish/config/zod/server-config";
import type { MeasurementSystem } from "@norish/shared/contracts";

import type { MultiWordUnit } from "./unit-localization";
import { isHeadingText, lineNamesNoFood } from "./ingredient-text";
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
    isHeadingText(description) || (isGroupHeader && quantity == null && !/[:,]./.test(description));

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

/** The parser's own size units' spellings ("large", "lg."): a size is part of the name. */
const SIZE_WORDS = new Set(
  LIBRARY_UNIT_WORDS.flatMap(([id, word]) =>
    ["large", "medium", "small"].includes(id) ? [word.toLowerCase()] : []
  )
);

const sizesByMap = new WeakMap<UnitsMap, readonly string[]>();

/** The size words the units map spells no unit with: part of the name, as the parser reads them.
 * Folding the map's spellings takes about a millisecond, so it is done once per map. */
export function sizesOutside(units: UnitsMap): readonly string[] {
  const known = sizesByMap.get(units);

  if (known) return known;
  const spelled = new Set(
    Object.entries(units).flatMap(([id, unit]) => unitSpellings(id, unit).map(foldUnitWord))
  );
  const sizes = [...SIZE_WORDS].filter((word) => !spelled.has(foldUnitWord(word)));

  sizesByMap.set(units, sizes);

  return sizes;
}

/** Whether a unit word is a size the units map spells no unit with. */
const isSizeWord = (word: string, units: UnitsMap) =>
  SIZE_WORDS.has(word.toLowerCase()) && sizesOutside(units).includes(word.toLowerCase());

/** A size word handed as a unit ("Large"), at the front of the name instead; null for any other
 * unit, one the units map spells, a heading and a name with a line break. */
function sizeInName(unit: string | null | undefined, name: string, units: UnitsMap): string | null {
  return unit && isSizeWord(unit, units) && !isHeadingText(name) && !/[\r\n]/.test(name)
    ? [unit, name].filter(Boolean).join(" ")
    : null;
}

/** A list's lines as stored lines, with the list-wide rules (list markers, comma decimals) applied. */
export function parseIngredientLines(
  lines: string | readonly string[],
  units: UnitsMap
): IngredientLine[] {
  const texts = [lines].flat();

  return readLines(texts, units, writesCommaDecimals(texts));
}

function readLines(texts: readonly string[], units: UnitsMap, commaDecimal = false) {
  return parseTexts(texts, units, commaDecimal).map((parsed): IngredientLine =>
    // A "#" line is a heading as written, a number in its title too ("# Teig 2").
    isHeadingText(parsed.text)
      ? {
          amount: null,
          amountMax: null,
          unit: null,
          name: headingOrName({ ...parsed, description: parsed.text }),
        }
      : toLine(parsed, units)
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

/** One line of text as a stored line; null for a blank one. */
export function parseIngredientLine(text: string, units: UnitsMap): IngredientLine | null {
  return readLines([text], units)[0] ?? null;
}

/** Whether the lines' leading amounts show a comma decimal and no line shows a dot decimal. A dot
 * one only cancels, so any dot decimal anywhere reads as one: a time, a name, a heading too. */
function writesCommaDecimals(lines: readonly string[]): boolean {
  const texts = withoutListMarkers(lines.flatMap((line) => line.split(/\r?\n/)));

  return (
    !lines.some(showsDotDecimal) &&
    texts.some((text) =>
      (LEADING_NUMBERS.exec(text)?.slice(1) ?? []).some(
        (end) => end?.includes(",") && SHOWS_MARK.test(end)
      )
    )
  );
}

/** A grocery as text reads it: one amount, a range's upper one. */
export type GroceryLine = Omit<IngredientLine, "amountMax">;

/** A leading number glued to what follows, directly, by a hyphen or as "%" ("7up", "7-up"), never
 * a multiplier sign's ("2x eggs"). Captures the hyphen and the words after it. */
const GLUED_NUMBER = /^\d+(?:[.,]\d+)?(?!x(?!\p{L}))(?:%|(-?)(\p{L}[^,;:()]*))/iu;

/** Whether a text with no unit read is a name that starts with a number: "100% juice", one hyphened
 * to words that are no unit or size ("7-up cola"), or a text of one such glued word ("7up"). */
function opensWithGluedName(text: string, units: UnitsMap): boolean {
  const glued = GLUED_NUMBER.exec(text);

  if (!glued || (glued[1] === "" && /\s/.test(text))) return false;
  const sizes = sizesOutside(units).map((size) => [size, size] as const);

  return !unitsAtFront(glued[2] ?? "", units, sizes).words;
}

/** One line of text as a grocery: a recipe line's parse, but its name is never a heading and a
 * range buys its upper amount. A name that starts with a number is kept whole ("7up"). */
export function parseGroceryLine(text: string, units: UnitsMap): GroceryLine | null {
  return parseEditedGroceryLine(text, undefined, units);
}

/** Text edited from `line`: where the parse finds no unit and the name opens with the line's unit,
 * as its id, a spelling of it or the unknown word itself, the unit stays the line's. */
export function parseEditedGroceryLine(
  text: string,
  line: { unit: string | null; name: string | null } | undefined,
  units: UnitsMap
): GroceryLine | null {
  const [parsed] = parseTexts([text], units);

  if (!parsed) return null;
  const { amount: lower, amountMax, unit } = toLine(parsed, units);
  const amount = amountMax ?? lower;
  const name = parsed.description;

  if (unit != null) return { amount, unit, name };
  const kept = keptUnit(name, line?.unit, units);

  if (kept) return { amount, unit: kept.unit, name: kept.rest || line?.name || name };

  return opensWithGluedName(parsed.text, units)
    ? { amount: null, unit, name: parsed.text }
    : { amount, unit, name };
}

/** An edited row's stored unit, where its unit-less text opens with that unit as its id, any
 * spelling of it or the unknown word itself, compared word by word; the rest is the name. */
export function keptUnit(
  text: string,
  storedLineUnit: string | null | undefined,
  units: UnitsMap
): { unit: string; rest: string } | null {
  if (!storedLineUnit || isSizeWord(storedLineUnit, units)) return null;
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
  const amount = storedAmount(line.amount);
  const sized = sizeInName(unit, name, units);

  // A range is stored only by this release, but for its size; a non-numeric amount is left alone.
  if (
    (amount != null && !Number.isFinite(amount)) ||
    (line.amountMax != null && sized == null) ||
    isHeadingText(name) ||
    /[\r\n]/.test(name)
  ) {
    return line;
  }
  if (sized != null) return withSizeInName(line, units);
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

/** A numeric column reads as a string ("1.000"); NaN for anything that isn't a number. */
const storedAmount = (amount: StoredLine["amount"]) =>
  amount == null ? null : Number(String(amount).trim() || NaN);

/** A line whose unit is a size the map spells no unit with ("2 | large | eggs"), the size opening
 * its name, read then with no unit; any other line as it is. Upgrades and recipe writes share it. */
export function withSizeInName<L extends StoredLine>(line: L, units: UnitsMap): L {
  const amount = storedAmount(line.amount);
  const sized = sizeInName(line.unit, line.name, units);

  if (sized == null || (amount != null && !Number.isFinite(amount))) return line;
  const moved = fromOlderRelease({ ...line, unit: null, name: sized }, units);

  return lineNamesNoFood({ text: line.name, amount }) ===
    lineNamesNoFood({ text: moved.name, amount })
    ? moved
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
  const [parsed] = parseTexts([text], units, false, true);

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

/** Texts' lines, without their list markers, as the parser reads each one, with that text. An
 * `older` line is read as an older release stored it: no multiplier sign or thousands mark. */
function parseTexts(
  input: readonly string[],
  units: UnitsMap,
  commaDecimal = false,
  older = false
): (ParsedText & { text: string })[] {
  const lines = input.flatMap((line) => line.split(/\r?\n/));

  // Flatten locale-aware units for parse-ingredient library
  const flatUnits = flattenForLibrary(units);
  const multiWordUnits = collectMultiWordUnits(units);
  // Read only where a line holds a size's letters, for a map not folded before.
  const sizes = lines.some((text) =>
    [...SIZE_WORDS].some((word) => text.toLowerCase().includes(word))
  )
    ? sizesOutside(units)
    : [];
  const parse = (text: string) => parseLine(text, flatUnits, multiWordUnits, sizes);
  // A map that spells a unit "x" reads "2 x" as that unit.
  const multiplier =
    !older && !["x", "×"].some((sign) => Object.hasOwn(units, normalizeUnit(sign, units)));
  const thousand = older
    ? null
    : (token: string, unit: string | null) => thousandOf(token, unit, commaDecimal);

  const read = (text: string): (ParsedText & { text: string })[] => {
    const range = parseLeadingRange(text, parse, thousand, multiplier);

    return range
      ? [{ ...range, text }]
      : inThousands(text, parseSingleAmount(text, parse), thousand).map((one) => ({
          ...one,
          amountMax: null,
          text,
        }));
  };

  return withoutListMarkers(lines).flatMap((written) => {
    if (!written) return [];
    const sign = multiplier ? MULTIPLIER.exec(written) : null;
    const a = read(written);

    if (!sign) return a;
    // "2x eggs" reads as "2 eggs" only where that keeps the amounts and reads no unit ("2 x EL Öl").
    const b = read(`${sign[1]}${written.slice(sign[0].length)}`);
    const count = (one: ParsedText, at: number) =>
      one.unitOfMeasure == null &&
      one.quantity === a[at]?.quantity &&
      one.amountMax === a[at]?.amountMax;

    return b.length === a.length && b.every(count) ? b : a;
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

/** A range's end, or a leading amount, as a thousand; null where it is none. */
type ThousandOf = (token: string, unit: string | null) => number | null;

/** Strip a leading "A sep B" range and parse "B rest" alone, for its unit and name. Without
 * `thousand` it reads as an older release did; with `sign`, a kept sign after B opens the name. */
function parseLeadingRange(
  text: string,
  parse: (line: string) => Ingredient[],
  thousand: ThousandOf | null,
  sign: boolean
): ParsedText | null {
  const candidate = text.replace(SLASH_NUMBERS, slashRange);
  const match = (sign ? RANGE_OPENER_BEFORE_SIGN : RANGE_OPENER).exec(candidate);

  if (!match) return null;
  const [written, from = "", to = ""] = match;
  const rest = candidate.slice(written.length);
  const lower = amountOf(from, parse);

  // "1 or 2 or 3 EL Öl": the first amount, every other word as the name.
  if (TRAILING_WORD_RANGE.test(rest)) {
    return lower == null || candidate !== text
      ? null
      : {
          quantity: thousand?.(from, null) ?? lower,
          amountMax: null,
          unitOfMeasure: null,
          description: text.slice(from.length).trim(),
          isGroupHeader: false,
        };
  }
  const upper = amountOf(to, parse);

  if (lower == null || upper == null || (!thousand && upper <= lower)) return null;

  const parsed = parse(`${to}${rest}`);
  const [only] = parsed;

  if (parsed.length !== 1 || only!.quantity !== upper) return null;
  // Both ends read plainly and with thousands marks; the one that rises, the marked one if both do.
  // A range written with a slash ("1/1,000") has no thousands.
  const unit = only!.unitOfMeasureID ?? null;
  const [low, high] = candidate === text ? [thousand?.(from, unit), thousand?.(to, unit)] : [];
  const marksRise = (low ?? lower) < (high ?? upper) && (low != null || high != null);
  const marked = marksRise && (upper <= lower || (low != null && high != null));

  // No range: one amount, as the parser reads the line; with a mark, its own thousand ("1.000-1 g").
  if (!marked && upper <= lower) {
    const value = candidate === text ? thousand?.(from, null) : null;
    const [alone, ...more] = value == null ? [] : parseSingleAmount(text, parse);

    return alone && !more.length && alone.quantity === lower
      ? { ...alone, quantity: value!, amountMax: null }
      : null;
  }

  return {
    quantity: marked ? (low ?? lower) : lower,
    amountMax: marked ? (high ?? upper) : upper,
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
  sizes: readonly string[]
): Ingredient[] {
  // Normalize comma decimals to periods (European format => US format)
  const normalizedLine = withDecimalPoints(text).replace(SLASH_NUMBERS, slashRange);
  const collapsed = withMultiWordUnitCollapsed(normalizedLine, multiWordUnits, flatUnits);

  // Parse with flattened units
  const parsed = parseIngredient(collapsed.line, {
    additionalUOMs: collapsed.units,
    ignoreUOMs: sizes,
  });
  const restored = collapsed.unitText ? restoreUnitText(parsed, collapsed.unitText) : parsed;

  return restored.map((ingredient) => withEveryWord(ingredient, normalizedLine, text));
}

/** What may follow an amount and open the rest of a line: a letter, "(" or a multiplier sign. */
const NAME_START = "\\p{L}(×";

/** A leading amount with one mark before three digits, before its unit: "1,000 g", "1.250 ml". */
const MARKED_THOUSAND = new RegExp(`^([1-9]\\d{0,2}[.,]\\d{3})(?=\\s*[${NAME_START}])`, "u");

/** The units a comma thousand is read in outside a comma-decimal list; in any other a decimal. */
const THOUSAND_UNITS = new Set(["gram", "milliliter", "milligram"]);

/** A dot thousand in a comma-decimal list: "1.000", "12.500"; never "1.125" or "1234.500". */
const DOT_THOUSAND = String.raw`[1-9]\d{0,2}\.\d\d0`;
const DOT_THOUSAND_TOKEN = new RegExp(`^${DOT_THOUSAND}$`);
/** Every dot thousand written as a whole number: the one dot that shows no dot decimal. */
const DOT_THOUSANDS = new RegExp(String.raw`(?<![\d.,])${DOT_THOUSAND}(?![\d.,])`, "g");

/** Any dot before a digit but a dot thousand's: "1.30", "1.125", "1.2345", "0.500", ".5". */
const showsDotDecimal = (line: string) => /\.\d/.test(line.replace(DOT_THOUSANDS, ""));

/** `token` as a thousand: in a comma-decimal list "1.000", ending in 0 as the editors' dot decimals
 * never do; in any other "1,000" in `THOUSAND_UNITS`. */
export function thousandOf(token: string, unit: string | null, commaDecimal: boolean) {
  const isThousand = commaDecimal
    ? DOT_THOUSAND_TOKEN.test(token)
    : /^[1-9]\d{0,2},\d{3}$/.test(token) && THOUSAND_UNITS.has(unit ?? "");

  return isThousand ? Number(token.replace(/[.,]/, "")) : null;
}

/** A single-amount parse with a thousand at the text's front read as one. */
function inThousands(text: string, parsed: Ingredient[], thousand: ThousandOf | null) {
  const match = MARKED_THOUSAND.exec(text);
  const [only] = parsed;
  const value =
    match && parsed.length === 1 ? thousand?.(match[1]!, only!.unitOfMeasureID ?? null) : null;

  return value != null &&
    only!.quantity === Number(match![1]!.replace(",", ".")) &&
    !RANGE_WORD_AFTER.test(text.slice(match![0].length))
    ? [{ ...only!, quantity: value }]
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
const DASHES = "\\-\\u2010-\\u2014\\u2212~\\u301C";
const RANGE_DASH_SEP = `\\s*[${DASHES}]\\s*`;

/** Language range words joining two leading amounts, with whitespace on both sides. */
const RANGE_WORD_SEP = `\\s+(?:${RANGE_WORDS.map(escapeRegExp).join("|")})\\s+`;

/** One amount token: mixed number, fraction, decimal (dot or comma), integer or vulgar fraction. */
const VULGAR_FRACTION = `[${VULGAR_FRACTIONS}]`;
const AMOUNT = `(?:\\d+\\s+\\d+/\\d+|\\d+\\s*${VULGAR_FRACTION}|\\d+/\\d+|\\d+[.,]\\d+|\\.\\d+|\\d+|${VULGAR_FRACTION})`;

/** Leading "A sep B" followed by optional whitespace and one of `opens`. */
const rangeOpener = (opens: string) =>
  new RegExp(
    `^(${AMOUNT})(?:${RANGE_DASH_SEP}|${RANGE_WORD_SEP})(${AMOUNT})(?=\\s*[${opens}])`,
    "iu"
  );

/** A range before a letter or "("; and one where a multiplier sign opens the name as a letter does. */
const RANGE_OPENER = rangeOpener("\\p{L}(");
const RANGE_OPENER_BEFORE_SIGN = rangeOpener(NAME_START);

/** A number as a line opens with, whole: "1,5", "1.000", "1.5.2"; never one before "/" or ":". */
const LEADING_NUMBER = `\\d+(?:[.,]\\d+)*(?![\\d/:${VULGAR_FRACTIONS}]|[.,]\\d)`;

/** A line's leading amount, or both ends of its leading range. */
const LEADING_NUMBERS = new RegExp(
  `^(${LEADING_NUMBER})(?:(?:${RANGE_DASH_SEP}|${RANGE_WORD_SEP})(${LEADING_NUMBER}))?`,
  "iu"
);

/** A number that shows its decimal mark: one or two digits after it, or a lone zero before it. */
const SHOWS_MARK = /^(?:0[.,]\d+|\d+[.,]\d\d?)$/;

/** A range word right after a leading amount ("1,000 bis 2 g"). */
const RANGE_WORD_AFTER = new RegExp(`^${RANGE_WORD_SEP}`, "iu");

/** A third amount joined by a range word right after B ("1 bis 2 bis 3 EL Öl"). */
const TRAILING_WORD_RANGE = new RegExp(`^${RANGE_WORD_SEP}${AMOUNT}`, "iu");

/** "2x eggs", "2 × (400 g) tins": a non-zero amount, then a multiplier sign before a letter or "(".
 * It comes out only where the line keeps its amounts and reads no unit without it. */
const MULTIPLIER = new RegExp(
  `^(?!(?:0+(?:[.,]0+)?|[.,]0+)(?![\\d.,${VULGAR_FRACTIONS}]))(${AMOUNT}(?:(?:${RANGE_DASH_SEP}|${RANGE_WORD_SEP})${AMOUNT})?) ?[x×](?=\\s+[\\p{L}(])`,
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
