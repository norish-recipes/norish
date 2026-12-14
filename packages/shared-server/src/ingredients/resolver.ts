import type { IngredientAliasRow, IngredientRef } from "@norish/db/repositories/ingredient-aliases";
import type { LineResolution } from "@norish/db/repositories/ingredients";
import type { FlagReason } from "@norish/shared/contracts/ingredient-catalogue";
import type { LineJoin } from "@norish/shared/lib/line-foods";
import type { JoinedParts, SpellingKeys, SpellingRules } from "@norish/shared/lib/spelling-keys";
import { isStaleIngredientReference } from "@norish/db/repositories/constraint-violation";
import {
  addIngredientAliases,
  findAliasesNearFold,
  findFoodSpellingsByFolds,
  findIngredientAliasesByFolds,
  findIngredientsNamed,
  mintIngredientWithAliases,
} from "@norish/db/repositories/ingredient-aliases";
import {
  findIngredientHouseholds,
  findIngredientIdsAmong,
} from "@norish/db/repositories/ingredient-catalogue";
import { listJunkFolds } from "@norish/db/repositories/ingredient-junk-pile";
import {
  fileUndecidedMint,
  listParentlessMintsSpelledWith,
} from "@norish/db/repositories/ingredient-seed";
import { getIngredientWords, getUnits } from "@norish/shared-server/config/server-config-loader";
import { dbLogger } from "@norish/shared-server/logger";
import { groupBy } from "@norish/shared/lib/group-by";
import { stripHtmlTags } from "@norish/shared/lib/helpers";
import { catalogueLanguagesFor, norishReads } from "@norish/shared/lib/ingredient-names";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { distinctFoods, joinOf } from "@norish/shared/lib/line-foods";
import { mayBeASlip, onlyNearest, slipsNear } from "@norish/shared/lib/name-slips";
import {
  cleanSpelling,
  commaFoods,
  commaPieces,
  inflectedReadings,
  ingredientAliasFold,
  joinedParts,
  noteAt,
  notedParts,
  spellingKeys,
  spellingRules,
  wholeSpellingKeys,
} from "@norish/shared/lib/spelling-keys";

import type { ResolveMode } from "./resolve-mode";
import { announceMinted, announcingAfter } from "./minted";
import { mintsIn } from "./resolve-mode";

export type { ResolveMode } from "./resolve-mode";

/**
 * The one module that mints Ingredients and aliases (ADR-0037). A text resolves by its fold, its
 * stripped fold, its joined parts, a slip, else a flagged mint that AI's pass follows. Everything is
 * read in one household's catalogue, the seed plus its own, and minted there (ADR-0042).
 */

/**
 * Which rules the first two rungs and the parent from words follow. Raised whenever they change, so
 * the startup pass looks at undecided mints again under the new rules (`recheckUndecidedMints`).
 */
export const RUNG_VERSION = 12;

/** Who the resolution is for: the household whose catalogue it reads and mints in, and who added it. */
export interface ResolveActor {
  householdId: string;
  userId: string | null;
  /** The language the text is in, where the caller knows it. */
  locale?: string | null;
}

/** One text as written, and the alias and Ingredient it resolved to. */
export interface ResolvedIngredient extends IngredientRef {
  text: string;
}

/**
 * A text as the first two rungs read it: as written, its keys, the one key texts they read alike share
 * (`foodKey`), its plurals and diminutives, and the rules it was read by.
 */
interface Spelling extends SpellingKeys {
  text: string;
  key: string;
  inflected: string[];
  /** Where it ends before a note ("olie om te bakken"): the folds of the words before and after it. */
  noted: { head: string[]; rest: string[] } | null;
  rules: ResolverRules;
}

/** The spelling rules and the junk pile's folds (CONTEXT.md), which a name is read without. */
interface ResolverRules extends SpellingRules {
  junk: ReadonlySet<string>;
}

/** The pieces a cut makes (a comma, a joining word), without those whose fold or plain fold is junk. */
function withoutJunk(pieces: readonly string[], rules: ResolverRules): string[] {
  return pieces.filter((piece) => {
    if (rules.junk.has(ingredientAliasFold(piece))) return false;

    return !rules.junk.has(spellingKeys(piece, rules).plainFold);
  });
}

/**
 * A text without its comma pieces and joining-word parts on the junk pile; a part left keeps the
 * joining word before it.
 */
function withoutJunkPieces(text: string, rules: ResolverRules): string {
  const pieces = commaPieces(text);
  const kept = withoutJunk(pieces, rules);
  const rest = kept.length === pieces.length ? text : kept.join(",");
  const joined = joinedParts(rest, rules);

  if (!joined) return rest;
  const parts = new Set(withoutJunk(joined.parts, rules));
  const left = joined.parts.flatMap((part, index) => (parts.has(part) ? [index] : []));

  if (left.length === joined.parts.length) return rest;

  return left
    .flatMap((index, at) => [
      ...(at > 0 ? [joined.words[index - 1]!.text] : []),
      joined.parts[index]!,
    ])
    .join(" ");
}

/** The folds a name's words before and after its note are read by (`notedParts`). */
function notedReadings(key: string, rules: ResolverRules): Spelling["noted"] {
  const parts = notedParts(key, rules);

  if (!parts) return null;
  const readings = (fold: string) => (fold ? [fold, ...inflectedReadings(fold, rules, true)] : []);
  const rest = spellingKeys(parts.rest, rules);

  return { head: readings(parts.head), rest: readings(rest.plainFold || rest.fold) };
}

/** A text read on its pieces not on the junk pile: "boneless, skinless chicken" is "skinless chicken". */
function spellingOf(text: string, rules: ResolverRules, keysOf = spellingKeys): Spelling {
  const keys = keysOf(withoutJunkPieces(text, rules), rules);
  const key = keys.plainFold || keys.fold;

  return {
    text,
    ...keys,
    key,
    inflected: inflectedReadings(key, rules, true),
    noted: notedReadings(key, rules),
    rules,
  };
}

/** How long built rules are reused: a pass over an instance's history asks thousands of times a minute. */
export const RULES_TTL_MS = 10_000;

let builtRules: { at: number; rules: Promise<SpellingRules> } | null = null;
/** Each household's junk pile with the seed's, read as the rules are. */
const builtJunk = new Map<string, { at: number; junk: Promise<ReadonlySet<string>> }>();

/** Read the units map, the ingredient words and the junk piles afresh next time: one just changed. */
export function forgetSpellingRules(): void {
  builtRules = null;
  builtJunk.clear();
}

/** A value rebuilt at most every `RULES_TTL_MS`; a failed read is not kept. */
function fresh<T>(
  held: { at: number; value: Promise<T> } | undefined,
  read: () => Promise<T>,
  keep: (entry: { at: number; value: Promise<T> } | null) => void
): Promise<T> {
  const now = Date.now();

  if (held && now - held.at <= RULES_TTL_MS) return held.value;
  const value = read();
  const entry = { at: now, value };

  keep(entry);
  value.catch(() => keep(null));

  return value;
}

/**
 * The rules rung 2 reads a household's names by, with its junk pile and the seed's, rebuilt at most
 * every `RULES_TTL_MS` so an edit lands soon.
 */
export async function currentRules(householdId: string): Promise<ResolverRules> {
  const rules = fresh(
    builtRules ? { at: builtRules.at, value: builtRules.rules } : undefined,
    () =>
      Promise.all([getUnits(), getIngredientWords()]).then(([units, words]) =>
        spellingRules(units, words)
      ),
    (entry) => {
      builtRules = entry && { at: entry.at, rules: entry.value };
    }
  );
  const held = builtJunk.get(householdId);
  const junk = fresh(
    held && { at: held.at, value: held.junk },
    async () => new Set(await listJunkFolds(householdId)),
    (entry) => {
      if (entry) builtJunk.set(householdId, { at: entry.at, junk: entry.value });
      else builtJunk.delete(householdId);
    }
  );

  return { ...(await rules), junk: await junk };
}

/** The aliases the household's catalogue has for these spellings, by fold, in one query. */
async function knownAliases(
  householdId: string,
  spellings: readonly Spelling[]
): Promise<Map<string, IngredientAliasRow>> {
  const rows = await findIngredientAliasesByFolds(
    householdId,
    spellings.flatMap((spelling) => [
      spelling.fold,
      spelling.bareFold,
      spelling.plainFold,
      ...spelling.inflected,
      ...(spelling.noted?.head ?? []),
      ...(spelling.noted?.rest ?? []),
    ])
  );

  return new Map(rows.map((row) => [row.fold, row]));
}

/**
 * Rungs 1 and 2: the alias with the text's fold, else its bare or plain fold, else one its plain
 * name is a plural or diminutive of, or the reverse ("bosuien", "bosuitjes": "bosui").
 */
function matchKnown(
  spelling: Spelling,
  known: ReadonlyMap<string, IngredientAliasRow>
): IngredientAliasRow | undefined {
  return (
    known.get(spelling.fold) ??
    (spelling.bareFold ? known.get(spelling.bareFold) : undefined) ??
    (spelling.plainFold ? known.get(spelling.plainFold) : undefined) ??
    spelling.inflected.map((reading) => known.get(reading)).find((row) => row !== undefined)
  );
}

/**
 * Rungs 1 and 2, then the words before a note, where they name a known food and the words after it
 * none: "olie om te bakken" is olie, "kip met rijst" stays whole. Never names a mint.
 */
function matchRead(
  spelling: Spelling,
  known: ReadonlyMap<string, IngredientAliasRow>
): IngredientAliasRow | undefined {
  const whole = matchKnown(spelling, known);

  if (whole || !spelling.noted || spelling.noted.rest.some((fold) => known.has(fold))) return whole;

  return spelling.noted.head.map((fold) => known.get(fold)).find((row) => row !== undefined);
}

/** The as-written text a caller hands in, cleaned the way every stored name is. */
export function cleanIngredientText(text: string): string {
  return stripHtmlTags(text).replace(/\s+/g, " ").trim();
}

/**
 * Whether a text names no food as written or once cleaned (`namesNoFood`): markup alone, ")",
 * "($0.02)", or junk before its note ("Bakvorm met opstaande randen").
 */
function spellingNamesNoFood(spelling: Spelling): boolean {
  const head = spelling.noted?.head[0];

  return (
    namesNoFood(spelling.text) ||
    namesNoFood(spelling.clean) ||
    (head !== undefined && spelling.rules.junk.has(head))
  );
}

/**
 * Resolve texts as written to aliases, in order, null for one naming no food; texts that resolve
 * alike share an answer, so "onions" twice mints once.
 */
export async function resolveIngredients(
  texts: readonly string[],
  actor: ResolveActor,
  mode: ResolveMode = "person"
): Promise<Array<ResolvedIngredient | null>> {
  const resolved = await resolveTexts(texts, actor, mode, false);

  return resolved.map((one) => (one?.foods[0] ? { text: one.text, ...one.foods[0] } : null));
}

/** A split's foods in order: a found part as is, a text resolved without a split of its own. */
export async function resolveParts(
  parts: ReadonlyArray<string | ResolvedIngredient>,
  actor: ResolveActor,
  mode: ResolveMode = "person"
): Promise<ResolvedIngredient[]> {
  const resolved = await resolveIngredients(
    parts.filter((part) => typeof part === "string"),
    actor,
    mode
  );

  return parts
    .map((part) => (typeof part === "string" ? resolved.shift() : part))
    .filter((part) => part != null);
}

/** One text as written, and the foods it names in order, with how several go together. */
export interface ResolvedFoods extends LineResolution {
  text: string;
}

/** Resolve recipe lines' texts as `resolveIngredients` does, except that a text its words split names each food. */
export async function resolveLineFoods(
  texts: readonly string[],
  actor: ResolveActor,
  mode: ResolveMode = "person"
): Promise<Array<ResolvedFoods | null>> {
  return await resolveTexts(texts, actor, mode, true);
}

/** `resolveLineFoods` as a read: what the household's catalogue already names, writing nothing. */
export async function knownLineFoods(
  texts: readonly string[],
  householdId: string
): Promise<Array<ResolvedFoods | null>> {
  return await resolveTexts(texts, { householdId, userId: null }, "read", true);
}

/**
 * Each row once per food its name's words join, minting nothing: "zout en peper" a row each,
 * alternatives ("boter of olie") the first or each. The first keeps the row's id (ADR-0003).
 */
export async function typedParts<T extends { id?: string | null; name: string | null }>(
  householdId: string,
  rows: readonly T[],
  { alternatives }: { alternatives: "first" | "each" }
): Promise<Array<[T, ...T[]]>> {
  const rules = await currentRules(householdId);
  const read = rows.map((row) => ({
    row,
    spelling: spellingOf(cleanIngredientText(row.name ?? ""), rules),
  }));
  const { byWords } = await readByWords(
    householdId,
    read.map(({ spelling }) => spelling),
    rules,
    true
  );

  return read.map(({ row, spelling }) => {
    const named = byWords.get(spelling);
    const [first, ...rest] = named?.joined ? named.foods.map((food) => food.text) : [];

    if (first === undefined) return [row];

    const others = named?.joined === "together" || alternatives === "each" ? rest : [];

    return [{ ...row, name: first }, ...others.map((name) => ({ ...row, id: undefined, name }))];
  });
}

/**
 * The foods a typed text's commas separate (`commaFoods`), known or not, without junk; or the one
 * food the household knows the whole text by, its commas and junk pieces included.
 */
export async function readCommaFoods(
  householdId: string,
  text: string
): Promise<string[] | ResolvedIngredient> {
  const rules = await currentRules(householdId);
  const clean = cleanSpelling(cleanIngredientText(text));
  // Every food as written, a leading "and" kept, so one known by that "and" is found.
  const asWritten = commaFoods(clean, rules, () => true);
  const rows = await findIngredientAliasesByFolds(
    householdId,
    [clean, ...asWritten].map(ingredientAliasFold)
  );
  const known = new Map(rows.map((row) => [row.fold, row]));
  const whole = known.get(ingredientAliasFold(clean));

  const foodsOf = (spelled: string) =>
    commaFoods(spelled, rules, (food) => known.has(ingredientAliasFold(food)));
  const foods = foodsOf(clean);
  const foldsOf = (pieces: readonly string[]) => pieces.map(ingredientAliasFold).join(",");

  // A fold drops commas: "coconut, milk" is not the "coconut milk" the household knows.
  if (whole && (foods.length < 2 || foldsOf(foods) === foldsOf(foodsOf(whole.text)))) {
    return { text: clean, ...refOf(whole) };
  }

  return withoutJunk(foods, rules);
}

/** A text split at its joining words (`joinedParts`), each part's readings as spellings, in order. */
interface SpelledParts extends JoinedParts {
  readings: Spelling[][];
}

function spelledParts(clean: string, rules: ResolverRules): SpelledParts | null {
  const found = joinedParts(clean, rules);

  return (
    found && {
      ...found,
      readings: sharedWordReadings(found.parts, found.joined).map((texts) =>
        texts.map((text) => spellingOf(text, rules))
      ),
    }
  );
}

/**
 * Each part's readings: an alternative shorter than the last (the first) first takes its extra last
 * (first) words ("cherry or grape tomatoes": "cherry tomatoes"); a part ending in "-" only that way.
 */
function sharedWordReadings(parts: readonly string[], joined: LineJoin): string[][] {
  const words = parts.map((part) => part.split(" "));

  return words.map((own, index) => {
    const last = index === words.length - 1;
    const other = last ? words[0]! : words.at(-1)!;
    const hyphen = !last && own.at(-1)!.endsWith("-");
    // Foods joined together borrow only after a hyphen: "garlic and olive oil" is no garlic oil.
    const shorter = joined === "alternatives" || hyphen ? other.length - own.length : 0;
    const extra = Math.max(shorter, hyphen ? 1 : 0);
    const asWritten = parts[index]!;

    if (!extra) return [asWritten];
    const borrowed = last
      ? [...other.slice(0, extra), asWritten].join(" ")
      : [hyphen ? asWritten.slice(0, -1) : asWritten, ...other.slice(-extra)].join(" ");

    return hyphen ? [borrowed] : [borrowed, asWritten];
  });
}

/**
 * The foods a text's joining words split it into, each with the part naming it, where the first two
 * rungs know every part; parts that are one food name it alone. Undefined where they name no foods.
 */
function foodsByWords(
  parts: SpelledParts,
  known: ReadonlyMap<string, IngredientAliasRow>
): { foods: ResolvedIngredient[]; joined: LineJoin | null } | undefined {
  const matched = parts.readings.map((readings) =>
    readings
      .flatMap((reading) => {
        const alias = matchKnown(reading, known);

        return alias ? [{ reading, alias }] : [];
      })
      .at(0)
  );

  if (!matched.every((match) => match !== undefined)) return undefined;
  const aliases = matched.map((match) => match.alias);

  // A word that joins a measure somewhere ("of") splits no name whose every part is spelled there.
  const spelledIn = (languages: ReadonlySet<string>) => (alias: IngredientAliasRow) =>
    alias.locale !== null && catalogueLanguagesFor(alias.locale).every((l) => languages.has(l));

  if (parts.words.some((word) => aliases.every(spelledIn(word.connectorIn)))) return undefined;

  const foods = distinctFoods(
    aliases.map(({ aliasId, ingredientId }, index) => ({
      aliasId,
      ingredientId,
      text: matched[index]!.reading.text,
    }))
  );

  return { foods, joined: joinOf(foods, parts.joined) };
}

/** A line's pieces after its first comma, each cut at its "and" words ("peper, zout en tijm"). Not
 * `commaFoods`: one here may be preparation, so only those known count (`knownFoodsIn`). */
function laterPieces(clean: string, rules: ResolverRules): Spelling[] {
  return commaPieces(clean)
    .slice(1)
    .flatMap((piece) => {
      const parts = joinedParts(piece, rules);

      return parts?.joined === "together" ? parts.parts : [piece];
    })
    .filter((piece) => piece.trim())
    .map((piece) => spellingOf(piece, rules));
}

/** The known foods among a comma list's later pieces; the others are preparation ("diced"). */
function knownFoodsIn(
  pieces: readonly Spelling[],
  known: ReadonlyMap<string, IngredientAliasRow>
): IngredientAliasRow[] {
  return pieces.flatMap((piece) => {
    const alias = matchKnown(piece, known);

    return alias ? [alias] : [];
  });
}

/**
 * The aliases spellings and, with `splitJoined`, their joined parts match (none of `exceptId`), and
 * the foods the words name for each spelling not known whole. One query; mints nothing.
 */
async function readByWords(
  householdId: string,
  asWritten: readonly Spelling[],
  rules: ResolverRules,
  splitJoined: boolean,
  exceptId?: string
) {
  const spellings = asWritten.filter((spelling) => !spellingNamesNoFood(spelling));
  const splitting = splitJoined ? spellings : [];
  // Split as the plain name reads, so a leading "pinch of" joins no foods to "salt and pepper".
  const splits = new Map(
    splitting.flatMap((spelling) => {
      const spelled = spelledParts(spelling.plain || spelling.clean, rules);

      return spelled ? [[spelling, spelled] as const] : [];
    })
  );
  const lists = new Map(
    splitting.map((spelling) => [spelling, laterPieces(spelling.clean, rules)] as const)
  );
  const known = await knownAliases(householdId, [
    ...spellings,
    ...[...splits.values()].flatMap((found) => found.readings.flat()),
    ...[...lists.values()].flat(),
  ]);

  for (const [fold, row] of known) if (row.ingredientId === exceptId) known.delete(fold);

  const byWords = new Map(
    [...splits].flatMap(([spelling, found]) => {
      const foods = matchKnown(spelling, known) ? undefined : foodsByWords(found, known);

      return foods ? [[spelling, foods] as const] : [];
    })
  );
  // The first piece of a comma list is the food rung 2 reads; the known ones after it join it.
  // Only the whole text as written, known, is no list.
  const later = new Map(
    [...lists].flatMap(([spelling, pieces]) => {
      const foods = known.has(spelling.fold) ? [] : knownFoodsIn(pieces, known);

      return foods.length > 0 ? [[spelling, foods] as const] : [];
    })
  );

  return { spellings, known, byWords, later };
}

/** `splitJoined` reads a text not known whole by its joining words before anything is minted. */
async function resolveTexts(
  texts: readonly string[],
  actor: ResolveActor,
  mode: ResolveMode,
  splitJoined: boolean
): Promise<Array<ResolvedFoods | null>> {
  const { householdId } = actor;
  const rules = await currentRules(householdId);
  const asWritten = texts.map((text) => spellingOf(cleanIngredientText(text), rules));
  const { spellings, known, byWords, later } = await readByWords(
    householdId,
    asWritten,
    rules,
    splitJoined
  );
  const unknown = spellings.filter(
    (spelling) => !matchRead(spelling, known) && !byWords.has(spelling)
  );
  const slips = await findSlips(
    householdId,
    mode === "person" || mode === "upgrade" ? unknown : []
  );
  const resolved = new Map<Spelling, ResolvedFoods>();
  const minted = new Set<string>();
  // A comma list's later known foods join the foods its first piece names, all needed together.
  const listed = (
    spelling: Spelling,
    foods: IngredientRef[],
    joined: LineJoin | null
  ): ResolvedFoods => {
    const more = joined === "alternatives" ? [] : (later.get(spelling) ?? []).map(refOf);
    const all = distinctFoods([...foods, ...more]);

    return {
      text: spelling.text,
      foods: all,
      joined: more.length > 0 ? joinOf(all, "together") : joined,
    };
  };

  for (const spelling of spellings) {
    const named = byWords.get(spelling);

    if (named) {
      resolved.set(spelling, listed(spelling, named.foods.map(refOf), named.joined));
      continue;
    }

    const match = matchRead(spelling, known);

    if (!match && !mintsIn(mode)) continue;
    if (!match) {
      const slip = onlyNearest(slips.get(spelling.key) ?? []);
      // The food a slip names may have been merged away since it was found; the text is then minted.
      const joined = slip
        ? await addIngredientAliases({
            householdId,
            ingredientId: slip.ingredientId,
            aliases: [cleanAlias(spelling)],
            ownerId: actor.userId,
            locale: actor.locale ?? null,
          })
        : null;
      const { aliases: rows, created } = joined
        ? { aliases: joined, created: false }
        : await mint(spelling, actor, {
            // A mint for someone's action is unflagged: AI's pass, where on, looks at it after.
            flagReason: slip ? "food-gone" : mode === "upgrade" ? "upgrade" : null,
            parent: await parentFromWords(householdId, spelling),
          });

      for (const row of rows) known.set(row.fold, row);
      // Only a food created here is new: one the mint joined by name has had its pass.
      if (created) for (const row of rows) minted.add(row.ingredientId);
    }

    const alias = match ?? matchKnown(spelling, known)!;

    resolved.set(spelling, listed(spelling, [refOf(alias)], null));
  }

  // AI's pass follows a mint for someone's action, never a startup pass's.
  if (mode !== "upgrade") await announceMinted([...minted]);

  return asWritten.map((spelling) => resolved.get(spelling) ?? null);
}

/**
 * File the parentless undecided foods minted before these, in each one's household, under the one
 * their words now find ("verse krieltjes" once "krieltjes" is minted), as the recheck would: a mint
 * finds only foods already there. Once written, as a parent must be listed.
 */
async function adoptEarlierVariants(mintedIds: readonly string[]): Promise<void> {
  const minted = [...(await findIngredientHouseholds(mintedIds))].flatMap(([id, householdId]) =>
    householdId ? [{ id, householdId }] : []
  );

  for (const [householdId, ids] of groupBy(
    minted,
    (food) => food.householdId,
    (food) => food.id
  )) {
    for (const variant of await listParentlessMintsSpelledWith(householdId, ids)) {
      const parentId = await (await readName(householdId, variant.name)).parent(variant.id);

      if (parentId && ids.includes(parentId)) await fileUndecidedMint(variant.id, parentId);
    }
  }
}

/**
 * The known foods each spelling is a slip of the fingers from ("parmezan" for "parmezaan"), by its
 * key, best first (`slipsNear`).
 */
async function findSlips(
  householdId: string,
  spellings: readonly Spelling[],
  keep: (row: IngredientAliasRow) => boolean = () => true
): Promise<Map<string, FoundFood[]>> {
  const slips = new Map<string, FoundFood[]>();
  const keys = new Set(spellings.map((spelling) => spelling.key));

  await Promise.all(
    [...keys].map(async (key) => {
      if (!mayBeASlip(key)) return;
      const near = slipsNear(
        key,
        (await findAliasesNearFold(householdId, key)).filter(keep),
        (row) => row.fold,
        (row) => row.ingredientId
      );

      if (near.length > 0) {
        slips.set(
          key,
          near.map(({ item, score }) => ({ ...refOf(item), score, matched: item.text }))
        );
      }
    })
  );

  return slips;
}

/**
 * Resolve one text as written, or answer null where it names no food. For
 * the callers that take a single name from a person.
 */
export async function resolveIngredient(
  text: string,
  actor: ResolveActor,
  mode: ResolveMode = "person"
): Promise<ResolvedIngredient | null> {
  const [resolved] = await resolveIngredients([text], actor, mode);

  return resolved ?? null;
}

/** Rung 4: a flagged Ingredient named for the text's clean spelling, under the food its words suggest. */
async function mint(
  spelling: Spelling,
  actor: ResolveActor,
  { flagReason, parent }: { flagReason: FlagReason | null; parent: string | null }
) {
  const alias = cleanAlias(spelling);

  return await mintIngredientWithAliases({
    householdId: actor.householdId,
    name: alias.text,
    aliases: [alias],
    ownerId: actor.userId,
    locale: actor.locale ?? null,
    flagged: flagReason !== null,
    flagReason,
    parentId: parent,
  });
}

/**
 * The longest seeded spelling a mint's words end with (or its singular), or start with before forms
 * and sizes alone, read up to a word a name ends before ("in", "om"); else the longest a listed
 * own food has ("krieltjes" for "verse krieltjes"), never `exceptId`'s own; else null.
 */
async function parentFromWords(
  householdId: string,
  spelling: Spelling,
  exceptId?: string
): Promise<string | null> {
  const { rules } = spelling;
  const all = spelling.key.split(" ");
  const cut = noteAt(all, rules);
  const words = cut > 0 ? all.slice(0, cut) : all;
  const windows: string[] = [];

  // Longest first; within a length the words it ends with, then those it starts with before
  // cuts and sizes alone, then its end in the singular (the whole words only in the singular).
  for (let length = words.length; length >= 1; length -= 1) {
    // Where the window the words end with starts.
    const tail = words.length - length;
    // One word that is no food, or a cut ("julienne"), is no parent alone.
    const readable = (start: number) =>
      !(length === 1 && (rules.notFoods.has(words[start]!) || rules.forms.has(words[start]!)));
    const formed =
      tail > 0 &&
      readable(0) &&
      words.slice(length).every((word) => rules.forms.has(word) || rules.sizes.has(word));

    if ((length < words.length || cut > 0) && readable(tail)) {
      windows.push(words.slice(tail).join(" "));
    }
    if (formed) windows.push(words.slice(0, length).join(" "));
    if (readable(tail)) windows.push(...inflectedReadings(words.slice(tail).join(" "), rules));
  }

  if (windows.length === 0) return null;

  for (const among of ["seeded", "listed"] as const) {
    const spelled = new Map(
      (await findFoodSpellingsByFolds(householdId, windows, among))
        .filter((row) => norishReads(row.locale) && row.ingredientId !== exceptId)
        .map((row) => [row.fold, row.ingredientId])
    );
    const id = windows.map((window) => spelled.get(window)).find((found) => found !== undefined);

    if (id) return id;
  }

  return null;
}

/** A name read again under today's rules, for the startup passes over what earlier versions left. */
export interface NameRead {
  /** The plain name it would be minted under today, where that differs from the name itself. */
  plain: { text: string; fold: string } | null;
  /** The clean spelling it reduces to, as a mint or a join adds it, read with junk kept. */
  clean: { text: string; fold: string };
  /** The parent its words would file it under, never the food `exceptId` itself. */
  parent: (exceptId?: string) => Promise<string | null>;
  /** Where joined ("zout en peper") and every part is a known food but `ownId`: those and the join. */
  parts: (ownId: string) => Promise<{ parts: ResolvedIngredient[]; joined: LineJoin } | null>;
}

export async function readName(householdId: string, text: string): Promise<NameRead> {
  const rules = await currentRules(householdId);
  const cleaned = cleanIngredientText(text);
  const spelling = spellingOf(cleaned, rules);
  // The first-start cleanup reads without the junk pile: junk is left to AI's spelling check.
  const junkKept = { ...rules, junk: new Set<string>() };
  const withJunk = spellingOf(cleaned, junkKept);

  return {
    plain:
      spelling.plainFold && spelling.plainFold !== spelling.fold
        ? { text: spelling.plain, fold: spelling.plainFold }
        : null,
    clean: cleanAlias(withJunk),
    parent: (exceptId) => parentFromWords(householdId, spelling, exceptId),
    parts: async (ownId) => {
      const named = (await readByWords(householdId, [withJunk], junkKept, true, ownId)).byWords.get(
        withJunk
      );

      return named?.joined ? { parts: named.foods, joined: named.joined } : null;
    },
  };
}

/** The one alias a spelling gives its food: its plain name, else its words ("(salt)" is "salt"). */
function cleanAlias({ clean, fold, plain, plainFold }: Spelling) {
  if (plainFold) return { text: plain, fold: plainFold };

  return {
    text: clean
      .replace(/[()[\]{}]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    fold,
  };
}

/**
 * The Ingredient a text already resolves to in the household by rungs 1 and 2, else null: for
 * readers, which must never mint.
 */
export async function findIngredientFor(
  householdId: string,
  text: string
): Promise<IngredientRef | null> {
  const cleaned = cleanIngredientText(text);

  if (!cleaned) return null;

  const spelling = spellingOf(cleaned, await currentRules(householdId));
  const match = matchRead(spelling, await knownAliases(householdId, [spelling]));

  return match ? refOf(match) : null;
}

/**
 * The spelling of the known food a text names before its note, where the words after it name
 * none ("olie om te bakken" is olie), ignoring what spells the whole text; else null.
 */
export async function findFoodBeforeNote(
  householdId: string,
  text: string
): Promise<IngredientAliasRow | null> {
  const spelling = spellingOf(cleanIngredientText(text), await currentRules(householdId));

  if (!spelling.noted) return null;
  const known = await knownAliases(householdId, [spelling]);

  if (spelling.noted.rest.some((fold) => known.has(fold))) return null;

  return (
    spelling.noted.head.map((fold) => known.get(fold)).find((row) => row !== undefined) ?? null
  );
}

/**
 * A food a name finds, scored `EXACT` by its own spelling, less by a slip (`slipsNear`), and the
 * spelling of it that matched.
 */
export type FoundFood = IngredientRef & { score: number; matched: string };

const EXACT = 1;

/** Whether a name found the food by its own spelling, not a slip of the fingers. */
export function isExact(found: FoundFood): boolean {
  return found.score === EXACT;
}

/** Just the alias and food of a row that carries more. */
export function refOf({ aliasId, ingredientId }: IngredientRef): IngredientRef {
  return { aliasId, ingredientId };
}

/**
 * Each readable spelling's food other than `ingredientId` (and `among` those): the food named it,
 * else the one food rungs 1–2 find in a language Norish reads; and that filter, for slips.
 */
async function otherFoodsSpelled(
  householdId: string,
  ingredientId: string,
  spellings: readonly Spelling[],
  among?: "listed" | "seeded"
) {
  const readable = spellings.filter((spelling) => spelling.text && !spellingNamesNoFood(spelling));
  const all = await knownAliases(householdId, readable);
  const names = await findIngredientsNamed(
    householdId,
    readable.flatMap((spelling) => [spelling.fold, spelling.clean.toLowerCase()])
  );
  const kept =
    among &&
    (await findIngredientIdsAmong(
      householdId,
      [...all.values(), ...names].map((row) => row.ingredientId),
      among
    ));
  const amongThem = (row: IngredientRef) => !kept || kept.has(row.ingredientId);
  // Only by a spelling in a language Norish reads: AI's "bun" is not pear's Volapük "bün".
  const other = (row: IngredientAliasRow) =>
    row.ingredientId !== ingredientId && norishReads(row.locale);
  const known = new Map([...all].filter(([, row]) => other(row) && amongThem(row)));
  // A food's name beats another food's spelling (yam's Croatian "jam" is not the food jam); a
  // spelling the asked food holds stays its own, so a split moves it to the food named for it.
  const named = new Map(
    names
      .filter((row) => row.ingredientId !== ingredientId && amongThem(row))
      .map((row) => [ingredientAliasFold(row.name), { ...refOf(row), text: row.name }])
  );
  const byName = (spelling: Spelling) =>
    all.get(spelling.fold)?.ingredientId === ingredientId ? undefined : named.get(spelling.fold);
  const matched = new Map(
    readable.map((spelling) => [spelling, byName(spelling) ?? matchKnown(spelling, known)])
  );

  return { matched, other };
}

/** The foods other than `ingredientId` rungs 1–2 find in its household for a mint's spellings, for the recheck. */
export async function findOtherFoodsSpelled(
  householdId: string,
  ingredientId: string,
  texts: readonly string[]
): Promise<Set<string>> {
  const rules = await currentRules(householdId);
  const spellings = texts.map((text) => spellingOf(cleanIngredientText(text), rules));
  const { matched } = await otherFoodsSpelled(householdId, ingredientId, spellings);

  return new Set([...matched.values()].flatMap((match) => (match ? [match.ingredientId] : [])));
}

/**
 * The household's listed (or seeded) foods other than `except` each of AI's names finds, as written: the food
 * named it, else the one rungs 1–2 find, else every food a slip of the fingers away, best first.
 */
export async function findFood(
  householdId: string,
  names: readonly string[],
  { except, among }: { except: string; among: "listed" | "seeded" }
): Promise<FoundFood[][]> {
  const rules = await currentRules(householdId);
  const spellings = names.map((name) =>
    spellingOf(cleanIngredientText(name), rules, wholeSpellingKeys)
  );
  const { matched, other } = await otherFoodsSpelled(householdId, except, spellings, among);
  const slipped = await findSlips(
    householdId,
    [...matched].flatMap(([spelling, match]) => (match ? [] : [spelling])),
    other
  );
  const found = spellings.map((spelling): FoundFood[] => {
    const match = matched.get(spelling);

    if (match) return [{ ...refOf(match), score: EXACT, matched: match.text }];

    return (matched.has(spelling) && slipped.get(spelling.key)) || [];
  });
  // A hidden food is never AI's answer: no merge into it, no parent, no split part. A category is
  // a seeded food: an own one may be a placeholder ("toppings") whose lines leave the choice open.
  const kept = await findIngredientIdsAmong(
    householdId,
    found.flat().map((one) => one.ingredientId),
    among
  );

  return found.map((foods) => foods.filter((one) => kept.has(one.ingredientId)));
}

/**
 * Resolve, then write: the one way a reference to an Ingredient is stored. A write that finds its
 * food merged or deleted meanwhile runs `resolve` once more, never stale ids.
 */
export function writeResolved<R, T>(
  resolve: () => Promise<R>,
  write: (resolved: R) => Promise<T>
): Promise<T> {
  return announcingAfter(async () => {
    try {
      return await write(await resolve());
    } catch (error) {
      if (!isStaleIngredientReference(error)) throw error;
      dbLogger.warn(
        { err: error },
        "An Ingredient went away between resolving and writing; resolving again"
      );

      return await write(await resolve());
    }
  }, adoptEarlierVariants);
}
