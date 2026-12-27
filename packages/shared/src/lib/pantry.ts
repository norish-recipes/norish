import type { UnitsMap } from "@norish/config/zod/server-config";
import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import type { LineWithFoods } from "@norish/shared/lib/line-foods";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { foldName, nameWords } from "@norish/shared/lib/fold-name";
import { normalizeUnitForGrouping } from "@norish/shared/lib/grocery-grouping";
import { storedUnit, withoutListMarkers } from "@norish/shared/lib/ingredient-line";
import { catalogueLanguagesFor, ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import {
  BASE_SPELLING_RULES,
  cleanSpelling,
  commaFoods,
  DEFAULT_INGREDIENT_WORDS,
  foodKey,
  ingredientAliasFold,
  mayNameSeveralFoods,
  notedParts,
  readCommas,
  sameFood,
} from "@norish/shared/lib/spelling-keys";

type PantryLine = {
  ingredientId?: string | null;
  ingredientName?: string | null;
  alternativeIds?: readonly string[];
};

// A kind of any alternative covers the line. Unresolved text uses spelling alone.
function coversLine(item: PantryIngredientDto, line: PantryLine, rules: SpellingRules): boolean {
  const ids = line.ingredientId ? [line.ingredientId, ...(line.alternativeIds ?? [])] : [];

  return (
    isEntryOfFood(item, { ids, text: line.ingredientName }, rules) ||
    ids.some((id) => item.ancestorIds.includes(id))
  );
}

function matchingEntry(
  items: readonly PantryIngredientDto[],
  line: PantryLine,
  rules: SpellingRules,
  accepts: (entry: PantryIngredientDto) => boolean
): PantryIngredientDto | null {
  return items.find((item) => accepts(item) && coversLine(item, line, rules)) ?? null;
}

/** Dated entries soonest first, then undated; a run-out entry is its food's only one. */
function compareExpiry(
  a: Pick<PantryEntryFields, "expiryDate">,
  b: Pick<PantryEntryFields, "expiryDate">
): number {
  if (a.expiryDate === b.expiryDate) return 0;
  if (a.expiryDate === null || b.expiryDate === null) return a.expiryDate === null ? 1 : -1;

  return a.expiryDate < b.expiryDate ? -1 : 1;
}

/** `compareExpiry`, where entries that tie are told apart by id, the same on every device. */
function compareExpiryThenId(a: PantryFoldEntry, b: PantryFoldEntry): number {
  return compareExpiry(a, b) || (a.id < b.id ? -1 : 1);
}

/** Every entry at home that covers a recipe line, soonest first. */
export function pantryEntriesFor(
  today: string,
  items: readonly PantryIngredientDto[],
  line: PantryLine,
  rules: SpellingRules = BASE_SPELLING_RULES
): PantryIngredientDto[] {
  return items
    .filter((item) => isInPantry(item, today) && coversLine(item, line, rules))
    .sort(compareExpiry);
}

/** Why the Pantry ranks a recipe up: of the lines it covers, as the reader reads them, the entry
 * that expires soonest within the week. */
export function expiringEntryFor(
  today: string,
  items: readonly PantryIngredientDto[],
  lines: readonly Pick<LineWithFoods, "joined" | "foods">[]
): PantryIngredientDto | null {
  const expiring = lines.flatMap(({ joined, foods = [] }) => {
    const soonest = foods.map(({ ingredientId }) =>
      pantryEntriesFor(today, items, { ingredientId }).at(0)
    );

    // A line of alternatives needs one of its foods at home, any other line all of them.
    if (joined !== "alternatives" && soonest.includes(undefined)) return [];

    return soonest.filter(
      (entry) => entry?.expiryDate && pantryExpiryState(entry.expiryDate, today) !== "later"
    );
  });

  return expiring.filter((entry) => entry !== undefined).sort(compareExpiry)[0] ?? null;
}

/** One kept food as the Pantry lists it: its entries, soonest first. */
export interface PantryFood {
  /** Stable while the food is kept: its Ingredient, or the entry's id until it is resolved. */
  key: string;
  entries: PantryIngredientDto[];
}

/** The entries of each kept food, resolved ones first: the one rule for which entries are one food,
 * behind the list, a food's panel, its save and an add. One not resolved joins the food it names. */
export function groupPantryEntries<T extends HeldFood>(
  items: readonly T[],
  rules: SpellingRules = BASE_SPELLING_RULES
): T[][] {
  const resolved = new Map<string, T[]>();

  for (const item of items) {
    if (!item.ingredientId) continue;
    resolved.set(item.ingredientId, [...(resolved.get(item.ingredientId) ?? []), item]);
  }
  const foods = [...resolved.values()];
  // Shortest first, so "olie" is there for "olie om te bakken" to join, whichever was added first.
  const unresolved = items
    .filter((item) => !item.ingredientId)
    .sort((a, b) => a.name.length - b.name.length);

  for (const item of unresolved) {
    const named = foods.find(([first]) => namesFoodOf(item, first!, rules));

    if (named) named.push(item);
    else foods.push([item]);
  }

  return foods;
}

/** The `items` of the food `entry` would be of beside them, by `groupPantryEntries`. */
export function entriesOfFood<T extends HeldFood>(
  items: readonly T[],
  entry: HeldFood,
  rules: SpellingRules = BASE_SPELLING_RULES
): T[] {
  const food = groupPantryEntries<HeldFood>([...items, entry], rules).find((entries) =>
    entries.includes(entry)
  );

  return items.filter((item) => food?.includes(item));
}

/** The Pantry's list, on both apps: run-out foods A-Z, then dated foods by their soonest date
 * (so expired ones lead), then the rest A-Z. */
export function pantryFoods(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules = BASE_SPELLING_RULES
): PantryFood[] {
  const rank = ([first]: PantryIngredientDto[]) => (first!.runOut ? 0 : first!.expiryDate ? 1 : 2);

  return groupPantryEntries(items, rules)
    .map((entries) => ({
      key: entries[0]!.ingredientId || entries[0]!.id,
      entries: entries.sort(compareExpiry),
    }))
    .sort((a, b) => {
      const byRank = rank(a.entries) - rank(b.entries);
      const byName = () =>
        ingredientDisplayName(a.entries[0]!, locale).localeCompare(
          ingredientDisplayName(b.entries[0]!, locale),
          locale,
          { sensitivity: "base" }
        );

      return byRank || compareExpiry(a.entries[0]!, b.entries[0]!) || byName();
    });
}

/** Whether an entry is a text not resolved yet that may name several foods, so nothing may change or
 * join it: by the shipped words a list is shown with (`joinedByAnd`), or the administrator's. */
export function mayBeSeveralFoods(
  entry: Pick<PantryIngredientDto, "ingredientId" | "name">,
  rules: SpellingRules = BASE_SPELLING_RULES
): boolean {
  return (
    !entry.ingredientId &&
    [BASE_SPELLING_RULES, rules].some((words) => mayNameSeveralFoods(entry.name, words))
  );
}

/** Whether a food's card opens it: not while its text may name several foods. */
export const opensPantryFood = ({ entries: [first] }: PantryFood, rules: SpellingRules) =>
  !mayBeSeveralFoods(first!, rules);

/** Whether an entry not resolved yet names the food `held` is of, as far as is known here. */
function namesFoodOf(entry: HeldFood, held: HeldFood, rules: SpellingRules): boolean {
  if (mayBeSeveralFoods(entry, rules) || mayBeSeveralFoods(held, rules)) return false;

  // A known food named "chicken, diced" is no chicken: its name is matched whole.
  return namesOf(held).some((name) =>
    held.ingredientId && commaFoods(name, rules, () => true).length > 1
      ? ingredientAliasFold(name) === ingredientAliasFold(entry.name)
      : textNamesFood(entry.name, { name }, rules)
  );
}

/** Whether an entry is at home on the reader's date: neither run out nor expired. */
export function isInPantry(entry: Pick<PantryEntryFields, "runOut" | "expiryDate">, today: string) {
  return !entry.runOut && !isPantryEntryExpired(entry, today);
}

/** Stock that can cover a recipe line on the reader's date. */
export function pantryIngredientFor(
  today: string,
  items: readonly PantryIngredientDto[],
  line: PantryLine,
  rules: SpellingRules = BASE_SPELLING_RULES
) {
  return matchingEntry(items, line, rules, (entry) => isInPantry(entry, today));
}

/** Suggestions exclude even expired and run-out foods. */
export function keptIngredientFor(
  items: readonly PantryIngredientDto[],
  line: PantryLine,
  rules: SpellingRules = BASE_SPELLING_RULES
) {
  return matchingEntry(items, line, rules, () => true);
}

/** Any kept kind or alternative on the grocery list marks the recipe line. */
export function isLineOnTheList(
  items: readonly PantryIngredientDto[],
  line: PantryLine,
  onTheList: readonly string[],
  rules: SpellingRules = BASE_SPELLING_RULES
) {
  return matchingEntry(items, line, rules, (entry) => onTheList.includes(entry.id)) !== null;
}

/** Whether a Pantry entry is of one of these Ingredients, never a kind of it. One added offline has
 * no Ingredient until it syncs, and is matched on its name meanwhile, as a text without one is. */
function isEntryOfFood(
  entry: Pick<PantryIngredientDto, "ingredientId" | "name" | "localeNames">,
  food: { ids: readonly string[]; text: string | null | undefined },
  rules: SpellingRules = BASE_SPELLING_RULES
): boolean {
  return food.ids.length > 0 && entry.ingredientId
    ? food.ids.includes(entry.ingredientId)
    : textNamesFood(food.text, entry, rules);
}

/** Whether `text` names `food` by spelling alone, the rule `pantryIngredientFor` uses for text:
 * any of the food's names, plurals counted, read up to a note. */
export function textNamesFood(
  text: string | null | undefined,
  food: { name: string; localeNames?: LocaleNames },
  rules: SpellingRules = BASE_SPELLING_RULES
): boolean {
  const key = foodKey(text, rules);
  // Read up to a note as the resolver does ("olie om te bakken" is olie); only the resolver knows
  // whether the words after it name a food ("kip met rijst"), which syncing settles.
  const noted = notedParts(key, rules)?.head;

  return (
    key !== "" &&
    [food.name, ...Object.values(food.localeNames ?? {})].some(
      (name) => sameFood(name, text, rules) || (noted !== undefined && sameFood(name, noted, rules))
    )
  );
}

/** A food a screen holds. An `ingredientId` of "" is a text not resolved yet. */
export type HeldFood = { name: string; localeNames?: LocaleNames; ingredientId: string };

/** A food the catalogue's search finds. */
export type FoundFood = { id: string; name: string; localeNames?: LocaleNames };

/** A found food as it would be held. */
const heldAs = ({ id, name, localeNames }: FoundFood): HeldFood => ({
  ingredientId: id,
  name,
  localeNames,
});

const namesOf = (food: HeldFood) => [food.name, ...Object.values(food.localeNames ?? {})];

/** Reads the Pantry field's text: the `foods` its commas separate, the one `entry` it shows as until
 * the server answers, and the `kept` entries of that entry's food, `named`. */
export function readTypedFoods<T extends HeldFood>(
  typed: string,
  kept: readonly T[],
  rules: SpellingRules,
  { catalogue = [], locale = "en" }: { catalogue?: readonly FoundFood[]; locale?: string } = {}
): { foods: string[]; entry: HeldFood; named: T[] } {
  // An entry not resolved yet is a text someone typed, which says nothing of what is known.
  const known = [...kept.filter((food) => food.ingredientId), ...catalogue.map(heldAs)];
  const read = readCommas(typed, rules, (spelled) => {
    const fold = ingredientAliasFold(spelled);

    return known
      .flatMap((food) => namesOf(food).map((text) => ({ text, id: food.ingredientId })))
      .find(({ text }) => ingredientAliasFold(text) === fold);
  });
  const foods = Array.isArray(read) ? read : [cleanSpelling(typed)];
  const entry = {
    name: joinedByAnd(foods, locale),
    ingredientId: Array.isArray(read) ? "" : read.id,
  };

  return { foods, entry, named: entriesOfFood(kept, entry, rules) };
}

/** A checkbox a pasted list's line opens with: "[ ]", "[x]", "☐", "✔️". */
const CHECKBOX = /^(?:\[[ xX✓✔]?\]|[☐☑☒✓✔✅⬜]\uFE0F?)\s*/u;

/** A numbered list's marker ("1.", "2)"), never the start of an amount ("1.5 kg"). */
const NUMBERED = /^\d+[.)](?:\s+|$)/;

/** A comma piece that only says how a food comes ("finely diced"), never a food of its own. */
function isPreparation(piece: string, rules: SpellingRules): boolean {
  const words = ingredientAliasFold(piece).split(" ");

  return (
    words.some((word) => rules.preparation.has(word)) &&
    words.every(
      (word) =>
        rules.preparation.has(word) || rules.qualifiers.has(word) || rules.joiningWords.has(word)
    )
  );
}

/** The groceries a typed or pasted text names: each line's, its commas read as the Pantry's field
 * reads them, without blank lines, bullets, numbering and checkboxes. More than one makes it a list. */
export function readGroceryList(
  text: string,
  kept: readonly HeldFood[],
  rules: SpellingRules
): string[] {
  const lines = withoutListMarkers(text.split(/[\r\n\u2028\u2029]+/)).filter(Boolean);
  // Only a pasted list is numbered; one typed line keeps its number.
  const numbered = lines.length > 1;

  return lines.flatMap((marked) => {
    const line = (numbered ? marked.replace(NUMBERED, "") : marked)
      .replace(CHECKBOX, "")
      .replace(/[\s,]+$/, "")
      .trim();

    if (!line) return [];
    const foods: string[] = [];

    for (const food of readTypedFoods(line, kept, rules).foods) {
      // The Pantry drops a preparation; a grocery keeps it with the food before it.
      if (foods.length > 0 && isPreparation(food, rules)) foods.push(`${foods.pop()}, ${food}`);
      else foods.push(food);
    }

    return foods.length > 1 ? foods : [line];
  });
}

/** A food a screen offers or lists: a typed name, or the Ingredient it was picked as. */
export type ListedFood = string | { ingredientId: string; name: string; localeNames?: LocaleNames };

/** Whether two foods are one: a typed name finds a picked food as the Pantry's field does, by the
 * foods it reads, and two names by their spellings. */
export function sameListedFood(a: ListedFood, b: ListedFood, rules: SpellingRules): boolean {
  const names = (typed: string, picked: HeldFood) =>
    readTypedFoods(typed, [picked], rules).named.length > 0;

  if (typeof a === "string") return typeof b === "string" ? sameFood(a, b, rules) : names(a, b);

  return typeof b === "string" ? names(b, a) : a.ingredientId === b.ingredientId;
}

/** The foods of a list as its one unsynced entry is named, joined by the locale's "and": a word, as
 * a fold drops "&" and a comma, and "coconut & milk" would count as the coconut milk at home. */
export function joinedByAnd(foods: readonly string[], locale: string) {
  const and = catalogueLanguagesFor(locale)
    .flatMap((language) => DEFAULT_INGREDIENT_WORDS[language]?.together ?? [])
    .find((word) => foldName(word));

  return foods.join(` ${and ?? "and"} `);
}

type OnTheListGrocery = { name?: string | null; ingredientId?: string | null; isDone: boolean };
type OnTheListFood = Pick<PantryIngredientDto, "ingredientId" | "name"> & {
  localeNames?: LocaleNames;
};

/**
 * The groceries that put a kept food _on the list_, none where it is not:
 * every grocery of the same Ingredient still to buy, however it got there
 * (typed, added from a recipe, or put there from the Pantry). Asked by the
 * Pantry page and the add-to-groceries panel alike.
 *
 * It deliberately differs from `pantryIngredientFor` (ADR-0036): only the
 * same food counts, never a kind of it, because red onions bought for one
 * recipe restock nobody's onions; and a ticked grocery
 * never counts, because ticking it off was the restock. A grocery nothing
 * has resolved yet (added offline, or a moment ago), or a kept food added
 * offline, is matched on its food key against the food's name or its name in
 * a language, the fallback coverage uses, and on nothing looser.
 */
export function groceriesOnTheList<G extends OnTheListGrocery>(
  groceries: readonly G[],
  item: OnTheListFood,
  rules: SpellingRules = BASE_SPELLING_RULES
): G[] {
  const names = [item.name, ...Object.values(item.localeNames ?? {})];

  return groceries.filter((grocery) => {
    if (grocery.isDone) return false;
    if (grocery.ingredientId && item.ingredientId) {
      return grocery.ingredientId === item.ingredientId;
    }

    return (
      foodKey(grocery.name, rules) !== "" &&
      names.some((name) => sameFood(name, grocery.name, rules))
    );
  });
}

/**
 * The Pantry as a person reads it: by the name they see, in their own
 * language and alphabet. The locale is the reader's, not the runtime's — "ö"
 * files with "o" in German and after "z" in Swedish, and a server and a
 * browser must not disagree about it.
 */
export function sortPantryIngredients<
  T extends Pick<PantryIngredientDto, "name"> & { localeNames?: LocaleNames },
>(items: readonly T[], locale: string): T[] {
  return [...items].sort((a, b) =>
    ingredientDisplayName(a, locale).localeCompare(ingredientDisplayName(b, locale), locale, {
      sensitivity: "base",
    })
  );
}

/** Whether a kept food goes by a name, in any language, containing every one of the folded words. */
function hasNameContaining(item: PantryIngredientDto, words: readonly string[]): boolean {
  return [item.name, ...Object.values(item.localeNames)].some((name) => {
    const folded = foldName(name);

    return words.every((word) => folded.includes(word));
  });
}

/** The kept foods with a name, in any language, holding every word of the text, or that the text
 * names as a food, in the reader's order; no text keeps them all. */
export function searchPantry(
  items: readonly PantryIngredientDto[],
  text: string,
  locale: string,
  rules: SpellingRules = BASE_SPELLING_RULES
): PantryIngredientDto[] {
  const words = nameWords(text);

  return sortPantryIngredients(items, locale).filter(
    (item) =>
      words.length === 0 ||
      hasNameContaining(item, words) ||
      keptIngredientFor([item], { ingredientName: text }, rules) !== null
  );
}

/** How many suggested foods show before Show more. */
export const SUGGESTIONS_SHOWN = 6;

/** The suggested foods shown: the first `SUGGESTIONS_SHOWN` until Show more, and whether it shows. */
export function shownSuggestions<T>(
  offered: readonly T[],
  showAll: boolean
): { shown: T[]; more: boolean } {
  const more = !showAll && offered.length > SUGGESTIONS_SHOWN;

  return { shown: more ? offered.slice(0, SUGGESTIONS_SHOWN) : [...offered], more };
}

/** The suggested foods the Pantry does not cover, by the rule the server used to suggest them. */
export function uncoveredSuggestions<T extends { ingredientId: string; name: string }>(
  items: readonly PantryIngredientDto[],
  suggestions: readonly T[],
  rules: SpellingRules = BASE_SPELLING_RULES
): T[] {
  return suggestions.filter(
    (food) =>
      keptIngredientFor(
        items,
        { ingredientId: food.ingredientId, ingredientName: food.name },
        rules
      ) === null
  );
}

/** The least and the most an amount column holds. */
export const PANTRY_AMOUNT_MIN = 0.001;
export const PANTRY_AMOUNT_MAX = 9_999_999.999;

/** An amount to the column's 3 decimal places. */
export function roundPantryAmount(amount: number): number {
  return Math.round(amount * 1000) / 1000;
}

/** What a member may say of an entry beside its food. */
export interface PantryStock {
  amount: number | null;
  unit: string | null;
  expiryDate: string | null;
}

/** The stock fields of one Pantry entry. */
export interface PantryEntryFields extends PantryStock {
  runOut: boolean;
}

/** What was given of an entry's stock, null for the rest. */
export function pantryStock({
  amount = null,
  unit = null,
  expiryDate = null,
}: Partial<PantryStock>): PantryStock {
  return { amount, unit, expiryDate };
}

/** One stored entry of a food, as the folding rule reads it. */
export interface PantryFoldEntry extends PantryEntryFields {
  id: string;
}

/** One entry being added to a food. */
interface PantryEntryInput extends PantryStock {
  id: string;
}

/** An edit of one entry's stock: what it leaves out stays as it is. */
export type PantryEntryEdit = Partial<PantryStock>;

type PantryAddPlan =
  | { action: "noop"; entryId: string }
  | { action: "insert"; entryId: string; fields: PantryEntryFields; deleteIds: string[] }
  | { action: "update"; entryId: string; fields: PantryEntryFields; deleteIds: string[] };

/** What one save of a food changes: entries updated, put in and gone. */
interface PantrySavePlan {
  updated: Array<{ id: string; fields: PantryEntryFields }>;
  added: Array<{ id: string; fields: PantryEntryFields }>;
  removedIds: string[];
}

interface PantryFoldedUpdate {
  id: string;
  fields: PantryEntryFields;
  source: "target" | "incoming";
}

interface PantryFoldPlan {
  /** Target or incoming entries whose fields changed by folding. */
  updated: PantryFoldedUpdate[];
  /** Incoming entries that stay entries of their own at the destination. */
  distinctIncoming: Array<{ id: string; fields: PantryEntryFields }>;
  /** Target entries dropped (such as a run-out entry beaten by active incoming entries). */
  deleteTargetIds: string[];
  /** Incoming entries folded into a surviving entry or dropped against active target entries. */
  deleteIncomingIds: string[];
}

/** What a member said of an entry as it is stored, its unit by the map's id as a Grocery's is. */
export function withStoredUnit<S extends Partial<PantryStock>>(stock: S, units: UnitsMap): S {
  return stock.unit == null ? stock : { ...stock, unit: storedUnit(stock.unit.trim(), units) };
}

/** A save as it is stored: each unit an edit or the restock names, as {@link withStoredUnit}. */
export function withStoredUnits(save: PantryFoodSaveInput, units: UnitsMap): PantryFoodSaveInput {
  return {
    ...save,
    entries: save.entries.map((entry) => ({
      ...entry,
      edit: entry.edit && withStoredUnit(entry.edit, units),
    })),
    restock: save.restock && withStoredUnit(save.restock, units),
  };
}

function sameSlot(
  a: Pick<PantryEntryFields, "expiryDate" | "unit">,
  b: Pick<PantryEntryFields, "expiryDate" | "unit">
): boolean {
  return (
    a.expiryDate === b.expiryDate &&
    normalizeUnitForGrouping(a.unit) === normalizeUnitForGrouping(b.unit)
  );
}

/** How many days count as expiring soon, on the screen and in the recipe ranking. */
export const PANTRY_EXPIRY_WEEK_DAYS = 7;

/** What an Expiry Date is on the reader's day; `soon` and nearer expire within the week. */
export function pantryExpiryState(
  expiryDate: string,
  today: string
): "expired" | "today" | "tomorrow" | "soon" | "later" {
  if (expiryDate < today) return "expired";
  const days = (Date.parse(expiryDate) - Date.parse(today)) / 86_400_000;

  if (days === 0) return "today";
  if (days === 1) return "tomorrow";

  return days < PANTRY_EXPIRY_WEEK_DAYS ? "soon" : "later";
}

/** Whether an entry can hold this amount. */
export function isHoldablePantryAmount(amount: number | null): boolean {
  return amount === null || (amount >= PANTRY_AMOUNT_MIN && amount <= PANTRY_AMOUNT_MAX);
}

/** Two entries would fold into more than an entry can hold. */
export class PantryAmountTooLargeError extends Error {
  constructor() {
    super("The amounts add up to more than a Pantry entry can hold");
  }
}

/** Two known amounts add up (to the column's 3 decimal places); one known amount beats an unknown one. */
function combinePantryAmounts(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return a ?? b;
  const sum = roundPantryAmount(a + b);

  if (sum > PANTRY_AMOUNT_MAX) throw new PantryAmountTooLargeError();

  return sum;
}

/** An entry is expired from the day after its Expiry Date; undated and run-out entries are not. */
export function isPantryEntryExpired(
  entry: Pick<PantryEntryFields, "expiryDate" | "runOut">,
  today: string
): boolean {
  return (
    !entry.runOut &&
    entry.expiryDate !== null &&
    pantryExpiryState(entry.expiryDate, today) === "expired"
  );
}

/** Whether an add names the food and nothing more: no entry of its own where one is at home. */
export function isPlainPantryAdd({ amount, expiryDate }: PantryStock): boolean {
  return amount === null && expiryDate === null;
}

/** Fold one new entry into a food's existing entries (ADR-0036). One that restocks a run-out food
 * takes its entry's place under its own id, so a change to it can find nobody else's restock. */
export function foldPantryAdd(
  existing: readonly PantryFoldEntry[],
  incoming: PantryEntryInput,
  today: string
): PantryAddPlan {
  const fields: PantryEntryFields = {
    amount: incoming.amount,
    unit: incoming.unit,
    expiryDate: incoming.expiryDate,
    runOut: false,
  };
  const active = existing.filter((entry) => !entry.runOut);
  // A food has either entries or one run-out entry.
  const deleteIds = existing.filter((entry) => entry.runOut).map((entry) => entry.id);

  // A plain add of a food with an unexpired active entry changes nothing.
  if (isPlainPantryAdd(fields)) {
    const unexpired = existing.filter((entry) => isInPantry(entry, today));

    if (unexpired.length > 0) {
      const exact = unexpired.find((entry) => sameSlot(entry, fields));

      return { action: "noop", entryId: (exact ?? unexpired[0])!.id };
    }
  }

  const match = active.find((entry) => sameSlot(entry, fields));

  if (match) {
    const nextAmount = combinePantryAmounts(match.amount, fields.amount);

    if (nextAmount === match.amount && deleteIds.length === 0) {
      return { action: "noop", entryId: match.id };
    }

    return {
      action: "update",
      entryId: match.id,
      fields: {
        amount: nextAmount,
        unit: match.unit,
        expiryDate: match.expiryDate,
        runOut: false,
      },
      deleteIds,
    };
  }

  return { action: "insert", entryId: incoming.id, fields, deleteIds };
}

/** The edit that makes an entry hold this stock: what differs, null where nothing does. */
export function pantryEntryEdit(entry: PantryStock, stock: PantryStock): PantryEntryEdit | null {
  const edit: PantryEntryEdit = {
    ...(stock.amount !== entry.amount && { amount: stock.amount }),
    ...(stock.unit !== entry.unit && { unit: stock.unit }),
    ...(stock.expiryDate !== entry.expiryDate && { expiryDate: stock.expiryDate }),
  };

  return Object.keys(edit).length > 0 ? edit : null;
}

/** Fold entries across moves without a reader's `today`: active (expired or not) beats run-out,
 * matching `(expiryDate, unit)` slots combine, and two run-out sides keep any known amount. */
export function foldPantryEntries(
  target: readonly PantryFoldEntry[],
  incoming: readonly PantryFoldEntry[]
): PantryFoldPlan {
  const tagged = [
    ...target.map((entry) => ({ entry, source: "target" as const })),
    ...incoming.map((entry) => ({ entry, source: "incoming" as const })),
  ];
  const active = tagged.filter(({ entry }) => !entry.runOut);
  const runOuts = tagged.filter(({ entry }) => entry.runOut);

  const updated: PantryFoldedUpdate[] = [];
  const distinctIncoming: Array<{ id: string; fields: PantryEntryFields }> = [];
  const deleteTargetIds: string[] = [];
  const deleteIncomingIds: string[] = [];

  const drop = (item: { entry: PantryFoldEntry; source: "target" | "incoming" }) => {
    (item.source === "target" ? deleteTargetIds : deleteIncomingIds).push(item.entry.id);
  };

  if (active.length === 0) {
    const [survivor, ...rest] = runOuts;

    if (survivor) {
      const remembered =
        survivor.entry.amount !== null
          ? survivor.entry
          : (rest.find(({ entry }) => entry.amount !== null)?.entry ?? survivor.entry);
      const fields: PantryEntryFields = {
        amount: remembered.amount,
        unit: remembered.unit,
        expiryDate: null,
        runOut: true,
      };
      const changed =
        fields.amount !== survivor.entry.amount ||
        fields.unit !== survivor.entry.unit ||
        fields.expiryDate !== survivor.entry.expiryDate;

      if (changed) {
        updated.push({ id: survivor.entry.id, fields, source: survivor.source });
      } else if (survivor.source === "incoming") {
        distinctIncoming.push({ id: survivor.entry.id, fields });
      }
    }
    for (const extra of rest) drop(extra);

    return { updated, distinctIncoming, deleteTargetIds, deleteIncomingIds };
  }

  for (const runOut of runOuts) drop(runOut);

  const slots = new Map<
    string,
    {
      id: string;
      source: "target" | "incoming";
      initial: PantryEntryFields;
      fields: PantryEntryFields;
    }
  >();

  for (const item of active) {
    const fields: PantryEntryFields = {
      amount: item.entry.amount,
      unit: item.entry.unit,
      expiryDate: item.entry.expiryDate,
      runOut: false,
    };
    const key = `${fields.expiryDate ?? ""}\0${normalizeUnitForGrouping(fields.unit)}`;
    const held = slots.get(key);

    if (!held) {
      slots.set(key, {
        id: item.entry.id,
        source: item.source,
        initial: fields,
        fields: { ...fields },
      });
      continue;
    }

    held.fields.amount = combinePantryAmounts(held.fields.amount, fields.amount);
    drop(item);
  }

  for (const slot of slots.values()) {
    const changed =
      slot.fields.amount !== slot.initial.amount ||
      slot.fields.unit !== slot.initial.unit ||
      slot.fields.expiryDate !== slot.initial.expiryDate;

    if (changed) {
      updated.push({ id: slot.id, fields: slot.fields, source: slot.source });
    } else if (slot.source === "incoming") {
      distinctIncoming.push({ id: slot.id, fields: slot.fields });
    }
  }

  return { updated, distinctIncoming, deleteTargetIds, deleteIncomingIds };
}

/** Of entries used up together, the one whose amount their food last had: the last to expire, undated
 * ones after that. Of two that tie it is one with an amount, then the one with the later id. */
export function lastUsedUp<E extends PantryFoldEntry>(used: readonly E[]): E | undefined {
  const known = ({ amount }: E) => Number(amount !== null);

  return [...used]
    .sort((a, b) => compareExpiry(a, b) || known(a) - known(b) || compareExpiryThenId(a, b))
    .at(-1);
}

/** The most entries one save names: more than any food has, as a removal names every one of them. */
export const PANTRY_SAVE_ENTRIES_MAX = 1000;

/** The entries a save names. All that are still there must be of one food, or it is refused. */
export function pantrySaveIds({ id, entries, restock }: PantryFoodSaveInput): string[] {
  return [id, ...entries.map((entry) => entry.id), ...(restock ? [restock.id] : [])];
}

/** Whether an entry is still as it was when a change to it was made. One nothing but used up, and
 * run out already, is as asked whoever did it; nothing else can be changed of one that ran out. */
function isAsChanged(
  entry: PantryFoldEntry & { version: number },
  change: PantryFoodSaveInput["entries"][number],
  remove: boolean
): boolean {
  const seen = change.version === entry.version;

  if (remove || !entry.runOut) return seen;

  return !change.edit && (seen || change.used === true);
}

/** Folds everything a member changed of one food into its entries, whatever the order. Null, changing
 * nothing, where an entry named is gone or differs from the one the member changed. */
export function foldPantrySave(
  existing: readonly (PantryFoldEntry & { version: number })[],
  { entries, restock, remove = false }: PantryFoodSaveInput,
  today: string
): PantrySavePlan | null {
  const changes = new Map(entries.map((change) => [change.id, change]));
  const asSeen = existing.filter((entry) => {
    const change = changes.get(entry.id);

    return change && isAsChanged(entry, change, remove);
  });

  if (existing.length === 0 || asSeen.length !== changes.size) return null;
  // A restock is of a new entry, never of one the food has.
  if (restock && existing.some(({ id }) => id === restock.id)) return null;
  if (remove) {
    return asSeen.length === existing.length
      ? { updated: [], added: [], removedIds: existing.map(({ id }) => id) }
      : null;
  }

  const staying: PantryFoldEntry[] = existing.filter(({ id }) => !changes.has(id));
  const moved: PantryFoldEntry[] = [];
  const used: PantryFoldEntry[] = [];

  for (const entry of [...asSeen].sort(compareExpiryThenId)) {
    const change = changes.get(entry.id)!;

    if (entry.runOut) staying.push(entry);
    else (change.used ? used : moved).push({ ...entry, ...change.edit });
  }
  const last = lastUsedUp(used);

  // A food's last entry stays as run out, with the amount it had.
  if (last && staying.length + moved.length === 0) {
    staying.push({ ...last, expiryDate: null, runOut: true });
  }
  const folded = foldPantryEntries(staying, moved);
  const after = new Map(
    [...staying, ...moved].map((entry) => [
      entry.id,
      { ...pantryStock(entry), runOut: entry.runOut } satisfies PantryEntryFields,
    ])
  );

  for (const id of [...folded.deleteTargetIds, ...folded.deleteIncomingIds]) after.delete(id);
  for (const { id, fields } of folded.updated) after.set(id, fields);

  if (restock) {
    const held = [...after].map(([id, fields]) => ({ id, ...fields }));
    const plan = foldPantryAdd(held, { id: restock.id, ...pantryStock(restock) }, today);

    if (plan.action !== "noop") {
      for (const id of plan.deleteIds) after.delete(id);
      after.set(plan.entryId, plan.fields);
    }
  }
  const stored = new Map(existing.map((entry) => [entry.id, entry]));
  const result = [...after].map(([id, fields]) => ({ id, fields }));

  return {
    updated: result.filter(({ id, fields }) => {
      const entry = stored.get(id);

      return entry && (entry.runOut !== fields.runOut || pantryEntryEdit(entry, fields) !== null);
    }),
    added: result.filter(({ id }) => !stored.has(id)),
    removedIds: existing.filter(({ id }) => !after.has(id)).map(({ id }) => id),
  };
}
