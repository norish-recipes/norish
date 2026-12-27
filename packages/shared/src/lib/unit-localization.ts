import type { FlatUnitsMap, UnitsMap } from "@norish/config/zod/server-config";

import type { UnitStyle } from "../contracts/zod/device-preferences";
import { selectUnitForm } from "./unit-form-selector";

/**
 * Flatten locale-aware units config to flat format for parse-ingredient library.
 * Uses the first locale's short and plural forms so the parser can recognize both.
 */
export function flattenForLibrary(config: UnitsMap): FlatUnitsMap {
  const flattened: FlatUnitsMap = {};

  for (const [unitId, unitDef] of Object.entries(config)) {
    // Collect all locale-specific short and plural names
    const shortNames: string[] = Array.isArray(unitDef.short)
      ? unitDef.short.map((s) => s?.name).filter(Boolean as any)
      : [];

    const pluralNames: string[] = Array.isArray(unitDef.plural)
      ? unitDef.plural.map((p) => p?.name).filter(Boolean as any)
      : [];

    // Merge existing alternates with locale-specific forms and remove duplicates
    const mergedAlternates = Array.from(
      new Set([...(unitDef.alternates || []), ...shortNames, ...pluralNames])
    );

    flattened[unitId] = {
      short: shortNames[0] || unitId, // prefer first short form
      plural: pluralNames[0] || unitId, // prefer first plural form
      alternates: mergedAlternates,
    };
  }

  return flattened;
}

/** The vulgar fraction characters an amount is written with (¼ to ¾, ⅐ to ⅞), as a class's body. */
export const VULGAR_FRACTIONS = "\\u00BC-\\u00BE\\u2150-\\u215E";

/** Every spelling of a unit of the map: its id, its short and plural forms, and its alternates. */
export function unitSpellings(id: string, unit: UnitsMap[string] | undefined): string[] {
  if (!unit) return [];

  return [
    id,
    ...(unit.short ?? []).map((form) => form?.name),
    ...(unit.plural ?? []).map((form) => form?.name),
    ...(unit.alternates ?? []),
  ].filter((name): name is string => !!name);
}

/**
 * A unit name made of more than one word, as the ingredient parser must see it.
 *
 * `parse-ingredient` only ever tests the first word after the quantity, and
 * that word joined to the next one, against its unit table. So "cuillères à
 * soupe" is invisible to it while "càs" is recognised, and "spiseskefuld med
 * top" is read as the plain "spiseskefuld" it starts with (#535). Names
 * carrying punctuation the library's word split does not survive ("el,
 * gehäuft") fail the same way.
 */
export interface MultiWordUnit {
  /** The name, lowercased, as it is compared against a line. */
  phrase: string;
  /** The canonical unit ID the name belongs to. */
  unitId: string;
}

/**
 * Every configured unit name that is more than one word, longest first, so the
 * longest name a line actually starts with is the one that wins.
 */
export function collectMultiWordUnits(config: UnitsMap): MultiWordUnit[] {
  const found = new Map<string, string>();

  for (const [unitId, unitDef] of Object.entries(config)) {
    for (const name of unitSpellings(unitId, unitDef)) {
      const phrase = name.trim().toLowerCase();

      // A single word is already something the library handles for itself.
      if (!phrase || !/\s/.test(phrase)) continue;
      if (!found.has(phrase)) found.set(phrase, unitId);
    }
  }

  return [...found.entries()]
    .map(([phrase, unitId]) => ({ phrase, unitId }))
    .sort((a, b) => b.phrase.length - a.phrase.length);
}

/**
 * Everything a quantity is written with before the unit begins: digits,
 * decimal and thousands marks, range dashes, and the vulgar fractions people
 * paste in. Only used to find where to start looking for a unit name — the
 * quantity itself is still the parser's to read.
 */
const LEADING_QUANTITY = new RegExp(`^[\\s\\d.,/${VULGAR_FRACTIONS}-]*`, "u");

/** A unit name found at the head of a line, and where it sits in it. */
export interface LeadingUnitMatch extends MultiWordUnit {
  /** Index of the name in the line, after any leading quantity. */
  start: number;
  /** Index just past the name. */
  end: number;
}

/**
 * The multi-word unit name a line uses, if it names one directly after its
 * quantity.
 *
 * Anchored on purpose: a name is only a unit where a unit belongs. Searching
 * the whole line would find "t" inside "butter" and every other unit name that
 * happens to be a substring of an ingredient.
 */
export function findLeadingUnit(
  line: string,
  phrases: readonly MultiWordUnit[]
): LeadingUnitMatch | null {
  const start = LEADING_QUANTITY.exec(line)?.[0].length ?? 0;
  const rest = line.slice(start).toLowerCase();

  for (const { phrase, unitId } of phrases) {
    if (!rest.startsWith(phrase)) continue;

    // The name has to end where a word ends: "a pinch" must not match the
    // opening of "a pincher".
    const next = rest.charAt(phrase.length);

    if (next && /[\p{L}\p{N}]/u.test(next)) continue;

    return { phrase, unitId, start, end: start + phrase.length };
  }

  return null;
}

/** The unit words whose case names the unit: "T" is a tablespoon, "t" a teaspoon. */
const CASED_UNIT_WORDS = new Set(["T", "t"]);

/**
 * A unit word as it is compared, wherever one is read: trimmed, without a
 * trailing dot, one space between words, and in lower case, except "T" and
 * "t", which keep their case because it is all that tells a tablespoon from
 * a teaspoon (parse-ingredient reads them the same way). Every word of the
 * default units map folds to a word no other unit claims, so which unit a
 * word means never depends on the order a server reads the map in.
 */
export function foldUnitWord(word: string): string {
  const bare = word
    .trim()
    .replace(/(?<!\.)\.+$/, "")
    .replace(/\s+/g, " ");

  return CASED_UNIT_WORDS.has(bare) ? bare : bare.toLowerCase();
}

/**
 * Normalize a unit string to its canonical unit ID.
 * Used when SAVING ingredients to database.
 *
 * This searches through the units config to find which canonical ID
 * this abbreviation/alternate belongs to, comparing words as `foldUnitWord`
 * folds them.
 *
 * Examples:
 *   "gr" => "gram" (found in gram.alternates)
 *   "grammen" => "gram" (found in gram.alternates)
 *   "scheutje" => "splash" (found in splash.alternates)
 *   "EL" => "tablespoon" (found in tablespoon.short or alternates)
 *   "T" => "tablespoon", "t" => "teaspoon"
 */
export function normalizeUnit(unit: string, config: UnitsMap): string {
  if (!unit || unit.trim() === "") return "";

  // Not found in config - return as-is
  return unitIdsByWord(config).get(foldUnitWord(unit)) ?? unit;
}

const idsByMap = new WeakMap<UnitsMap, Map<string, string>>();

/** The unit id by folded spelling, built once per map; the first unit to spell a word keeps it. */
function unitIdsByWord(config: UnitsMap): Map<string, string> {
  const known = idsByMap.get(config);

  if (known) return known;
  const ids = new Map<string, string>();

  for (const [unitId, unitDef] of Object.entries(config)) {
    for (const word of unitSpellings(unitId, unitDef)) {
      const folded = foldUnitWord(word);

      if (!ids.has(folded)) ids.set(folded, unitId);
    }
  }
  idsByMap.set(config, ids);

  return ids;
}

/**
 * Format a unit for display based on user's locale.
 * Uses short form by default, and plural form when quantity > 1.
 *
 * @param unitId - The canonical unit ID (e.g., "gram", "tablespoon", "dash")
 * @param userLocale - User's locale (e.g., "en", "de-formal", "nl")
 * @param config - The locale-aware units configuration
 * @param quantity - Optional quantity used to decide singular/plural form
 * @returns The localized unit name
 *
 * @example
 * formatUnit("gram", "en", config) => "g"
 * formatUnit("gram", "de", config) => "g"
 * formatUnit("gram", "en", config, 2) => "grams"
 */
function getLocalizedUnitName(
  forms: Array<{ locale: string; name: string }>,
  userLocale: string
): string | null {
  // Try exact match first (e.g., "de-formal")
  const exactMatch = forms.find((f) => f.locale === userLocale);

  if (exactMatch) return exactMatch.name;

  // Try base locale match (e.g., "de" for "de-formal" or "de-informal")
  const baseLocale = userLocale.split("-")[0];

  if (baseLocale !== userLocale) {
    const baseMatch = forms.find(
      (f) => f.locale === baseLocale || f.locale.startsWith(baseLocale + "-")
    );

    if (baseMatch) return baseMatch.name;
  }

  // Fallback to English
  const en = forms.find((f) => f.locale === "en");

  if (en) return en.name;

  // Last resort: first available
  return forms[0]?.name ?? null;
}

/**
 * Whether a unit's short form abbreviates its plural ("g" for "grams", "el"
 * for "eetlepels") rather than being its singular ("cup", "leaf"): the last
 * words differ, and the short one is two letters or shares under two with it.
 */
function isAbbreviation(short: string, plural: string): boolean {
  const lastWord = (name: string) => name.trim().toLowerCase().split(/\s+/).at(-1) ?? "";
  const a = lastWord(short);
  const b = lastWord(plural);

  if (a === b) return false;

  let shared = 0;

  while (shared < a.length && a[shared] === b[shared]) shared++;

  return a.length <= 2 || shared < 2;
}

export function formatUnit(
  unitId: string,
  userLocale: string,
  config: UnitsMap,
  quantity?: number | null,
  style: UnitStyle = "written"
): string {
  const unitDef = config[unitId];

  if (!unitDef) return unitId; // Unknown unit, return as-is

  const singular = getLocalizedUnitName(unitDef.short, userLocale);
  const plural = getLocalizedUnitName(unitDef.plural, userLocale);

  if (style === "abbreviated" && singular && plural && isAbbreviation(singular, plural)) {
    return singular;
  }

  return (
    selectUnitForm(quantity, {
      singular,
      plural,
    }) ?? unitId
  );
}

/** A reader's unit formatters: a unit alone, and an amount with its unit. */
export function createUnitFormatter({
  locale,
  units,
  unitStyle,
}: {
  locale: string;
  units: UnitsMap;
  unitStyle?: UnitStyle;
}) {
  const toDecimals = (amount: number, decimals: 1 | 2) => {
    if (amount % 1 === 0) return amount.toString();

    // Not toFixed for two: it reads a total of 0.045 as 0.04.
    const rounded = decimals === 1 ? amount.toFixed(1) : String(Math.round(amount * 100) / 100);

    // One that would round to zero keeps its first two digits, so it never reads as zero.
    return amount > 0 && Number(rounded) === 0 ? Number(amount.toPrecision(2)).toString() : rounded;
  };

  const formatUnitOnly = (
    unit: string | null | undefined,
    amount?: number | null | undefined
  ): string => (unit ? formatUnit(unit, locale, units, amount, unitStyle) : "");

  const join = (
    amount: number | null | undefined,
    unit: string | null | undefined,
    spaceShortUnits: boolean,
    decimals: 1 | 2
  ): string => {
    const hasAmount = !!amount || amount === 0;

    if (!unit) return hasAmount ? `${toDecimals(amount ?? 0, decimals)}\u00D7` : "";

    if (!hasAmount) return formatUnit(unit, locale, units, amount, unitStyle);

    const shown = toDecimals(amount ?? 0, decimals);
    // The unit agrees with the number as shown: 1.004 kg reads "1 kilogram".
    const localizedUnit = formatUnit(unit, locale, units, Number(shown), unitStyle);

    return spaceShortUnits || localizedUnit.length > 2
      ? `${shown} ${localizedUnit}`
      : `${shown}${localizedUnit}`;
  };

  /** A unitless amount reads as a count ("2×"); a unit longer than two letters gets a space.
   * Pass 2 decimals for a total of several lines, which may be 1.02 cups or 1.25 kg. */
  const formatAmountUnit = (
    amount: number | null | undefined,
    unit: string | null | undefined,
    decimals: 1 | 2 = 1
  ): string => join(amount, unit, false, decimals);

  /** As `formatAmountUnit`, with the space before every unit ("1 lb"), as the recipe page reads. */
  const formatSpacedAmountUnit = (
    amount: number | null | undefined,
    unit: string | null | undefined,
    decimals: 1 | 2 = 1
  ): string => join(amount, unit, true, decimals);

  return { formatAmountUnit, formatSpacedAmountUnit, formatUnitOnly, locale, units };
}
