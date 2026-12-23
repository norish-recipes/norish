import type { UnitsMap } from "@norish/config/zod/server-config";

import { DEFAULT_INGREDIENT_WORDS, sameFoodKeys } from "./spelling-keys";
import {
  andsOf,
  asSpoken,
  calendarOf,
  dateSaid,
  ofLocale,
  pausesOf,
  readSpokenPart,
  spokenNumber,
  wordOf,
} from "./spoken-pantry";
import { collectMultiWordUnits, normalizeUnit } from "./unit-localization";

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

/** Words of a number the reading doesn't take ("twenty four", "half a litre", "one point five"), by
 * language: they only cancel an amount beside them. */
const PART_NUMBERS: Readonly<Record<string, RegExp>> = {
  en: /^(?:(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|half|halves|quarters?|thirds?|couple|few|several|point)$/u,
  nl: /^(?:der|veer|vijf|zes|zeven|acht|negen)tien$|(?:twin|der|veer|vijf|zes|zeven|tach|negen)tig$|(?:honderd|duizend)$|^(?:half|halve|kwart|derde|paar|enkele|anderhal(?:f|ve)|komma)$/u,
  de: /(?:zwan|vier|fünf|sech|sieb|acht|neun)zig$|dreißig$|(?<!jahr)(?:zehn|hundert|tausend)$|^(?:halb(?:e[nrsm]?)?|viertel|drittel|paar|einige|anderthalb|komma)$|einhalb$/u,
  fr: /^(?:treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|septante|huitante|nonante|cents?|mille|demie?s?|quarts?|tiers|quelques|virgule)$/u,
  es: /^(?:trece|catorce|quince|dieci(?:s[eé]is|siete|ocho|nueve)|veint(?:e|i(?:[uú]n|un[oa]|d[oó]s|tr[eé]s|cuatro|cinco|s[eé]is|siete|ocho|nueve))|(?:trei|cuare|cincue|sese|sete|oche|nove)nta|cien(?:to)?|(?:dos|tres|cuatro|seis|sete|ocho|nove)cient[oa]s|quinient[oa]s|mil|medi[oa]s?|cuartos?|tercios?|par|unos|unas|coma)$/u,
  it: /^(?:(?:tre|quattor|quin|se)dici|dici(?:assette|otto|annove)|(?:vent(?=[iuo])|(?:tre|quara|cinqua|sessa|setta|otta|nova)nt)(?:[ia](?:due|tr[eé]|quattro|cinque|sei|sette|nove)?|un[oa]?|otto)|(?:due|tre|quattro|cinque|sei|sette|otto|nove)?cento|(?:due|tre|quattro|cinque|sei|sette|otto|nove|dieci|venti|cento)mila|mille|mezz[oaie]|quart[oi]|terz[oi]|paio|virgola)$/u,
  pt: /^(?:treze|catorze|quatorze|quinze|dez(?:[ea]sse(?:is|te)|oito|[ea]nove)|vinte|(?:tri|quare|cinque|sesse|sete|oite|nove)nta|cem|cento|(?:(?:du|tre)z|quinh|(?:quatro|seis|sete|oito|nove)c)ent[oa]s|mil|mei[oa]s?|quartos?|terços?|par|uns|umas|vírgula)$/u,
  da: /^(?:tretten|fjorten|femten|seksten|sytten|atten|nitten|(?:\p{L}+og)?(?:tyve|tredive|fyrre|halvtreds|tres|halvfjerds|firs|halvfems)|hundrede|tusind|halv[et]?|kvart|par|komma)$/u,
  no: /^(?:tretten|fjorten|femten|seksten|sytten|atten|nitten|(?:tjue|tretti|førti|femti|seksti|sytti|åtti|nitti)(?:en|ett?|to|tre|fire|fem|seks|sju|åtte|ni)?|hundre|tusen|halv[et]?|kvart|par|komma)$/u,
  sv: /^(?:tretton|fjorton|femton|sexton|sjutton|arton|nitton|(?:tjugo|trettio|fyrtio|femtio|sextio|sjuttio|åttio|nittio)(?:en|ett|två|tre|fyra|fem|sex|sju|åtta|nio)?|hundra|tusen|halv[at]?|kvart|par|komma)$/u,
  fi: /^(?:kolme|neljä|viisi|kuusi|seitsemän|kahdeksan|yhdeksän)toista$|kymmentä|^(?:sata|(?:kaksi|kolme|neljä|viisi|kuusi|seitsemän|kahdeksan|yhdeksän)sataa|tuhat|\p{L}*tuhatta|puoli|puolikas|neljännes|pari|pilkku)$/u,
  pl: /(?:naście|dzieścia|dzieści|dziesiąt)$|^(?:sto|dwieście|trzysta|czterysta|\p{L}+ćset|(?:siedem|osiem)set|tysiące?|tysięcy|pół|ćwierć|kilka|para|przecinek)$/u,
  cs: /(?:náct|desát)$|^(?:dvacet|třicet|čtyřicet|sto|stě|sta|set|tisíce?|půl|čtvrt|pár|několik|cel(?:á|é|ých))$/u,
  hu: /^(?:tizen\p{L}+|húsz|huszon\p{L}+|(?:harminc|negyven|ötven|hatvan|hetven|nyolcvan|kilencven)\p{L}*|\p{L}*(?:száz|ezer)|fél|negyed|másfél|pár|egész)$/u,
  ru: /надцать$|^(?:двадцать|тридцать|сорок|\p{L}+десят|девяносто|сто|двести|триста|четыреста|\p{L}+ьсот|тысяч[аи]?|пол|половин\p{L}|полтор\p{L}|четверть|пар[аы]|несколько|целых|целая|запятая)$/u,
  uk: /надцять$|^(?:двадцять|тридцять|сорок|(?:п['ʼ]ят|шіст|сім|вісім)десят|дев['ʼ]яносто|сто|двісті|триста|чотириста|(?:п['ʼ]ят|шіст|сім|вісім|дев['ʼ]ят)сот|тисяч[аі]?|пів|половин\p{L}|півтор\p{L}|чверть|пар[аи]|кілька|цілих|ціла|кома)$/u,
  bg: /надесет$|^(?:двайсет|трийсет|четирийсет|шейсет|\p{L}+десет|сто|двеста|триста|\p{L}+стотин|хиляд[аи]|половин\p{L}?|четвърт|няколко|цяло|запетая)$/u,
};

/** The "to" of a range ("two to three") that is no lead-in to a day. */
const RANGE_TO: Readonly<Record<string, readonly string[]>> = {
  en: ["to"],
  fr: ["à"],
  es: ["a"],
  it: ["a"],
  pt: ["a"],
  cs: ["až"],
};

/** What takes back the words before it, by language. */
const CORRECTIONS: Readonly<Record<string, string>> = {
  en: "no wait, no, wait, sorry, i mean, actually",
  nl: "nee wacht, nee, wacht, sorry, ik bedoel",
  de: "nein warte, nein, warte, ich meine, entschuldigung",
  fr: "non attends, non, attends, pardon, je veux dire",
  es: "no espera, no, espera, perdón, quiero decir, digo",
  it: "no aspetta, no, aspetta, scusa, anzi, volevo dire",
  pt: "não espera, não, espera, desculpa, quero dizer, aliás",
  da: "nej vent, nej, vent, undskyld, jeg mener",
  no: "nei vent, nei, vent, unnskyld, jeg mener",
  sv: "nej vänta, nej, vänta, förlåt, jag menar",
  fi: "ei kun, eikun, ei, anteeksi, tarkoitan",
  pl: "nie czekaj, nie, czekaj, przepraszam, to znaczy",
  cs: "ne počkej, ne, počkej, pardon, chci říct",
  hu: "nem várj, nem, várj, bocsánat",
  ru: "нет подожди, нет, подожди, извини, вернее, то есть",
  uk: "ні зачекай, ні, зачекай, вибач, тобто",
  bg: "не чакай, не, чакай, извинявай, тоест",
  ar: "لا انتظر, لا, انتظر, أقصد",
  ko: "아니 잠깐, 아니, 잠깐",
};

/** Words of the phrase, from `at` up to `end`. */
interface Span {
  at: number;
  end: number;
}

/** The words as a text, without the pause after them. */
const withoutPause = (said: readonly string[]) =>
  said.join(" ").replace(/(?<![,.;،؛、。])[,.;،؛、。]+$/u, "");

const saysAt = (words: readonly string[], at: number, phrase: readonly string[]) =>
  phrase.every((word, k) => word === words[at + k]);

/** Which words belong to one of the phrases. */
function wordsIn(words: readonly string[], phrases: ReadonlyArray<readonly string[]>) {
  const found = words.map(() => false);

  for (const phrase of phrases)
    words.forEach((_, at) => {
      if (saysAt(words, at, phrase)) found.fill(true, at, at + phrase.length);
    });

  return found;
}

/** The phrase's words and what the reading knows each one as. */
function hearingOf(phrase: string, locale: string, units: UnitsMap, now: Date) {
  const text = asSpoken(phrase);
  const pauses = new Set(
    [...text.matchAll(new RegExp(pausesOf(locale), "giu"))].map(({ index }) => index)
  );
  const spoken = [...text.matchAll(/\S+/gu)];
  const said = spoken.map(([word]) => word);
  const words = said.map(wordOf);
  const known = calendarOf(locale, units, now);
  const ands = andsOf(locale);
  const joiners = [
    ...ands,
    ...(ofLocale(DEFAULT_INGREDIENT_WORDS, locale)?.alternatives ?? []),
    ...(ofLocale(RANGE_TO, locale) ?? []),
  ];
  const partNumber = ofLocale(PART_NUMBERS, locale);
  const containers = ofLocale(CONTAINERS, locale) ?? [];
  const isPart = (word: string) => partNumber?.test(word) ?? false;
  const isNumber = (word: string) =>
    /^[\d¼-¾⅐-⅞]/u.test(word) || spokenNumber(word, locale) !== null || isPart(word);
  const number = words.map((word) => word !== "" && word.split("-").every(isNumber));
  const manyWordUnits = collectMultiWordUnits(units).map(({ phrase }) => phrase.split(/\s+/));
  const inUnit = wordsIn(words, manyWordUnits);

  return {
    said,
    words,
    known,
    number,
    part: words.map(isPart),
    /** A pause after the word; a dash on its own is one too. */
    pause: spoken.map(
      ({ 0: word, index }, k) =>
        pauses.has(index + word.length - 1) || (words[k + 1] === "" && !ands.includes(said[k + 1]!))
    ),
    and: said.map((word) => ands.includes(word.toLowerCase())),
    joiner: said.map((word) => joiners.includes(word.toLowerCase())),
    of: words.map((word) => (ofLocale(OF, locale) ?? []).includes(word)),
    /** A word of an amount: a number, a unit or an everyday container. */
    amount: words.map(
      (word, k) =>
        number[k]! ||
        inUnit[k]! ||
        containers.includes(word) ||
        Object.hasOwn(units, normalizeUnit(word, units))
    ),
    lead: wordsIn(words, known?.leads ?? []),
    fill: words.map((word) => known?.fill.includes(word) ?? false),
    /** A word of a day, its lead-ins and the words joining its parts aside. */
    day: wordsIn(words, [
      ...(known?.relative.map((day) => day.words) ?? []),
      ...(known?.weekdays.flat() ?? []),
      ...(known?.months.flat().map((month) => [month]) ?? []),
      ...(known?.other.map((other) => [other]) ?? []),
    ]),
    corrections: (ofLocale(CORRECTIONS, locale)?.split(", ") ?? []).map((each) => each.split(" ")),
    read: (from: number, to: number) =>
      readSpokenPart(withoutPause(said.slice(from, to)), locale, units),
  };
}

type Hearing = ReturnType<typeof hearingOf>;

/** Where the amount said right before `at` starts, no earlier than `floor`: every number, unit and
 * container there, those a number is joined to too ("twenty four", "two or three"). */
function amountStart(heard: Hearing, at: number, floor: number): number {
  const { number, part, pause, joiner, of, amount } = heard;
  let start = at;

  for (let k = at - 1; k >= floor; k--) {
    // Over a pause only a number before a number: "two, three onions".
    if (pause[k] && !(start < at && number[k] && (number[start] || joiner[start]))) break;
    const joins =
      joiner[k] &&
      start < at &&
      k > floor &&
      (number[k - 1] || (amount[k - 1] && part[k + 1] && !pause[k - 1]));

    if (!amount[k] && !of[k] && !joins) break;
    start = k;
  }
  while (start < at && of[start] && !amount[start]) start++;

  return start;
}

/** Where the amount said from `at` on ends, no later than `limit`. */
function amountEnd({ number, pause, joiner, amount }: Hearing, at: number, limit: number): number {
  let end = at;

  while (end < limit && (end === at || !pause[end - 1])) {
    const joins = joiner[end] && end > at && number[end - 1] && number[end + 1];

    if (!amount[end] && !joins) break;
    end++;
  }

  return number[at] ? end : at;
}

/** A name's own words behind an amount it holds ("two eggs" is eggs). */
function foodStart({ amount, of }: Hearing, at: number, end: number): number {
  let start = at;

  while (start < end - 1 && (amount[start] || of[start])) start++;

  return start;
}

/** The place after any corrections said from `at` on. */
function afterCorrections(heard: Hearing, at: number): number {
  const said = heard.corrections.find((phrase) => saysAt(heard.words, at, phrase));

  return said ? afterCorrections(heard, at + said.length) : at;
}

/** A text's words apart from case, hyphens and other punctuation, each as the keys it matches on,
 * its letters first. */
const wordKeys = (text: string) =>
  text
    .split(/[\s\p{Pd}]+/u)
    .map(wordOf)
    .filter(Boolean)
    .map((word) => [word.replace(/[^\p{L}\p{M}\p{N}%]/gu, ""), ...sameFoodKeys(word)]);

type Keys = ReturnType<typeof wordKeys>;

const lettersOf = (name: Keys) => name.map(([letters]) => letters).join("");

/** Finds where a name is said first, in whole words from `from` on, apart from the places taken. */
function placeFinder({ words }: Hearing) {
  const keys = words.map(wordKeys);

  return (name: Keys, from = 0, taken: readonly Span[] = []): Span | undefined => {
    const letters = lettersOf(name);

    for (let at = from; at < words.length; at++) {
      const said: Keys = [];

      for (let end = at + 1; words[at] !== "" && end <= words.length; end++) {
        said.push(...keys[end - 1]!);
        const sameWords =
          said.length === name.length &&
          said.every((word, k) => word.some((key) => name[k]!.includes(key)));
        const saidLetters = lettersOf(said);
        const free = taken.every((place) => end <= place.at || at >= place.end);

        // By letters alone "chick-peas" is "chickpeas".
        if ((sameWords || saidLetters === letters) && free) return { at, end };
        if (said.length >= name.length && saidLetters.length >= letters.length) break;
      }
    }

    return undefined;
  };
}

/** Where the same food is said again after a correction ("two eggs, no wait, three eggs"). */
function correctedPlace(
  heard: Hearing,
  find: ReturnType<typeof placeFinder>,
  place: Span,
  places: readonly Span[]
): Span | undefined {
  const { said, words, pause, corrections } = heard;
  const name = wordKeys(said.slice(foodStart(heard, place.at, place.end), place.end).join(" "));
  const again = find(name, place.end);

  if (!again) return undefined;
  const holder = places.find(({ at, end }) => again.at < end && at < again.end);
  const same = !holder || foodStart(heard, holder.at, holder.end) === again.at;

  // Inside another food's name ("milk, no wait, oat milk") it is not said again.
  if (!same || (holder && holder.end !== again.end)) return undefined;
  const ends = places.map(({ end }) => end).filter((end) => end <= again.at);
  const from = Math.max(place.end, ...ends);
  const start = amountStart(heard, again.at, from);
  // A lone "no" takes back only on its own: "no milk" is no correction.
  const corrected = corrections.some((phrase) =>
    words.some((_, k) => {
      const end = k + phrase.length;

      return (
        k >= from &&
        end <= start &&
        saysAt(words, k, phrase) &&
        (phrase.length > 1 || end === start || pause[end - 1])
      );
    })
  );

  return corrected ? again : undefined;
}

/** A name's foods: it is cut at a pause and at an "and" before an amount. */
function foodsIn({ pause, and, number, amount, day, fill }: Hearing, { at, end }: Span): Span[] {
  const parts: Span[] = [];
  let from = at;

  for (let k = at; k < end; k++) {
    const joins = and[k] && number[k + 1] && !number[k - 1];

    if (!joins && !pause[k] && k < end - 1) continue;
    parts.push({ at: from, end: joins ? k : k + 1 });
    from = k + 1;
  }
  if (parts.length === 1) return parts;

  // The rest of a day ("December 24, 2027") is no food.
  return parts.filter((part) => {
    for (let k = part.at; k < part.end; k++) if (!amount[k] && !day[k] && !fill[k]) return true;

    return false;
  });
}

/** Step 1: where each food is said, in phrase order: longer names first, so a name inside another
 * keeps its own place, and a corrected food where it is said last. */
function placesOf(foods: readonly string[], heard: Hearing): Span[] {
  const find = placeFinder(heard);
  const names = foods.map((food) => wordKeys(asSpoken(food))).filter((name) => name.length > 0);
  const said: Span[] = [];

  for (const name of names.sort((a, b) => b.length - a.length)) {
    const place = find(name, 0, said);

    if (place) said.push(place);
  }
  const places = said.flatMap((place) => foodsIn(heard, place));
  const lastPlace = (place: Span): Span => {
    const again = correctedPlace(heard, find, place, places);

    return again ? lastPlace(again) : place;
  };

  // A food named twice by the model and corrected ends up in one place.
  return places
    .map(lastPlace)
    .filter((place, k, all) => all.findIndex(({ end }) => end === place.end) === k)
    .sort((a, b) => a.at - b.at);
}

/** The longest day said from `at` on, no later than `limit`: after a pause only with a lead-in,
 * and over one only up to the part's end ("until December 24, 2027"). */
function dayFrom({ words, pause, and, lead, known }: Hearing, at: number, limit: number) {
  if (!known || (at > 0 && pause[at - 1] && !lead[at])) return null;

  for (let end = limit; end > at; end--) {
    const over = pause.slice(at, end - 1).includes(true);
    const whole = end === words.length || pause[end - 1] || and[end];

    if (over && !whole && !/^\d{4}$/.test(words[end - 1]!)) continue;
    const date = dateSaid(words.slice(0, end), at, known);

    if (date) return { at, end, date };
  }

  return null;
}

/** Step 2: the words of one food: its amount from `start`, its name, an amount after it and its
 * day, which may be the name's own last words ("milk until Friday"). */
function pieceOf(heard: Hearing, place: Span, floor: number, next: Span | undefined) {
  const { words, number, pause } = heard;
  const limit = next?.at ?? words.length;
  const start = amountStart(heard, place.at, floor);
  let day: ReturnType<typeof dayFrom> = null;

  for (let k = place.at + 1; k <= place.end && !day; k++) {
    const said = dayFrom(heard, k, limit);

    if (said && said.end >= place.end) day = said;
  }
  let nameEnd = Math.min(day?.at ?? place.end, place.end);
  let end = nameEnd;

  if (start === place.at && foodStart(heard, place.at, nameEnd) === place.at) {
    for (let k = place.at + 1; k < nameEnd; k++)
      if (number[k] && amountEnd(heard, k, nameEnd) === nameEnd) nameEnd = k;
    if (!day && !pause[end - 1]) {
      const after = amountEnd(heard, end, limit);

      // An amount that runs up to the next food is that one's.
      if (!next || after <= amountStart(heard, next.at, end)) end = after;
    }
    day ??= dayFrom(heard, end, limit);
  }

  return { at: place.at, placeEnd: place.end, start, nameEnd, end, day };
}

type Piece = ReturnType<typeof pieceOf>;

/** Where the words a food may take start: after the one before it. */
const floorOf = (before: Piece | undefined) => before?.day?.end ?? before?.placeEnd ?? 0;

/** The name in a row read from the piece where it is the food as said, also behind a container and
 * "of" ("loaf of bread" is bread); null where the row holds a word the amount left over. */
function nameRead(heard: Hearing, { at, nameEnd }: Piece, row: string): string | null {
  const { said, words, of, amount, number } = heard;
  const read = row.split(/\s+/).map(wordOf);
  const extra = read.length - (nameEnd - at);

  if (!saysAt(words, nameEnd - read.length, read)) return null;
  if (extra <= 0) return nameEnd - read.length <= foodStart(heard, at, nameEnd) ? row : null;
  const contained =
    of[at - 1] && (extra === 1 || (extra === 2 && amount[at - 2] && !number[at - 2]));

  return contained ? withoutPause(said.slice(at, nameEnd)) : null;
}

/** Step 3: the piece's name and its amount, read once, with the words they are `from`. No amount
 * where the reading leaves a word of it over, or a day's word or a corrected number touches it. */
function amountOf(heard: Hearing, piece: Piece, floor: number, next: number) {
  const { said, number, amount, pause, lead, day } = heard;
  const { at, start, nameEnd, end } = piece;
  const isDay = (k: number) => lead[k] || day[k];
  const after = piece.day?.end ?? end;
  const corrected = afterCorrections(heard, after);
  const touched =
    (start > floor && !pause[start - 1] && isDay(start - 1)) ||
    (end > nameEnd && end < next && !piece.day && !pause[end - 1] && isDay(end)) ||
    (corrected > after && corrected < next && number[corrected]);
  const read = !touched && amount.slice(start, end).includes(true) && heard.read(start, end);
  const name = read && nameRead(heard, piece, read.name);

  if (name) return { name, amount: read.amount, unit: read.unit, from: { at: start, end } };
  const from = {
    at: foodStart(heard, at, nameEnd),
    end: Math.min(piece.day?.at ?? piece.placeEnd, piece.placeEnd),
  };

  return { name: withoutPause(said.slice(from.at, from.end)), amount: null, unit: null, from };
}

/** Whether nothing was left over straight after a day, before `next`: any word there, and past a
 * pause or an "and" another day, may make it a longer or another one. */
function dayStands(heard: Hearing, end: number, next: number): boolean {
  const { words, pause, and, lead, fill, day, number } = heard;

  if (end >= next) return true;
  if (!pause[end - 1] && !and[end]) return false;
  let start = and[end] ? end + 1 : end;

  while (words[start] === "") start++;
  const corrected = afterCorrections(heard, start);
  let on = corrected;

  while (fill[on]) on++;
  const another = day[on] || (on > corrected && number[on]) || (corrected > start && lead[on]);

  return on >= next || !another;
}

/** The model's names as rows, with the amounts and dates said whole around them, and the words of
 * the phrase (hesitations dropped), each `used` where a row was read from it. */
export function checkSpokenFoods(
  foods: readonly string[],
  phrase: string,
  locale: string,
  units: UnitsMap,
  now = new Date()
) {
  const heard = hearingOf(phrase, locale, units, now);
  const places = placesOf(foods, heard);
  const used = heard.said.map(() => false);
  const pieces: Piece[] = [];

  for (const [k, place] of places.entries())
    pieces.push(pieceOf(heard, place, floorOf(pieces.at(-1)), places[k + 1]));
  const read = pieces.map((piece, k) =>
    amountOf(heard, piece, floorOf(pieces[k - 1]), pieces[k + 1]?.start ?? used.length)
  );
  const rows = read.map(({ from, ...row }, k) => {
    const { day } = pieces[k]!;
    const stands = day && dayStands(heard, day.end, read[k + 1]?.from.at ?? used.length);

    used.fill(true, from.at, from.end);
    if (stands) used.fill(true, day.at, day.end);

    return { ...row, expiryDate: stands ? day.date : null };
  });

  return { rows, words: heard.said.map((word, k) => ({ word, used: used[k]! })) };
}
