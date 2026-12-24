import type { UnitsMap } from "@norish/config/zod/server-config";

import type { Calendar } from "./spoken-pantry";
import { DEFAULT_INGREDIENT_WORDS, sameFood, spellingRules } from "./spelling-keys";
import {
  andsOf,
  asSpoken,
  calendarOf,
  dateSaid,
  FOOD,
  isArticle,
  ofLocale,
  pausesOf,
  readSpokenPart,
  readSpokenPhrase,
  spokenNumber,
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

/** Whether a word holds a food: a unit or an everyday container. */
const holdsFood = (word: string, locale: string, units: UnitsMap) =>
  Object.hasOwn(units, normalizeUnit(word, units)) ||
  (ofLocale(CONTAINERS, locale) ?? []).includes(word);

/** The relative days, weekdays and months, as their words. */
const dayPhrases = (known: Calendar | null) => [
  ...(known?.relative.map((one) => one.words) ?? []),
  ...(known?.weekdays.flat() ?? []),
  ...(known?.months.flat().map((month) => [month]) ?? []),
];

const sameWords = (said: readonly string[], name: readonly string[]) =>
  said.length === name.length &&
  said.every((word, k) => word === name[k] || sameFood(word, name[k]));

/** Where each name is said, as the index of its first and after its last word, in the model's
 * order and apart. Null where one isn't there. */
function placesInOrder(names: readonly string[][], words: readonly string[]) {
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

/** The row's name as the model's, also behind a container and "of" ("loaf of bread" is bread),
 * the container a unit or an everyday one ("leche de coco" stays). */
function asNamed(row: string, name: readonly string[], locale: string, units: UnitsMap) {
  const said = row.split(/\s+/);
  const words = said.map(wordOf);
  const before = words.slice(0, -name.length);
  const [container, of] = before.length === 2 ? before : [undefined, before[0]];

  if (!sameWords(words.slice(-name.length), name)) return null;
  if (before.length === 0) return row;
  const contained =
    before.length <= 2 &&
    (ofLocale(OF, locale) ?? []).includes(of!) &&
    (container === undefined || holdsFood(container, locale, units));

  return contained ? said.slice(-name.length).join(" ") : null;
}

/** The names as rows where they explain every word but the "and"s around a food, else null. Each
 * name's words are read as the plain reading reads them, which must name the food as the model did. */
function readWhole(
  foods: readonly string[],
  said: readonly string[],
  locale: string,
  units: UnitsMap,
  known: Calendar | null
) {
  const names = foods.map((food) => asSpoken(food).split(/\s+/).map(wordOf).filter(Boolean));
  const places = names.length ? placesInOrder(names, said.map(wordOf)) : null;
  const ands = andsOf(locale);
  const joins = (at: number) => ["", ...ands].includes(wordOf(said[at]!));
  const startOf = (from: number, to: number) => {
    let start = from;

    while (start < to && joins(start)) start += 1;

    return start;
  };
  const read = (from: number, to: number) => {
    const start = startOf(from, to);

    return readSpokenPhrase(said.slice(start, to).join(" "), locale, units, { known, piece: true })
      .rows;
  };

  if (!places) return null;
  // A day ends in one of these or a digit: no other cut needs reading for one.
  const dayWords = new Set(["", ...dayPhrases(known).map((day) => day.at(-1)!)]);
  const rows: ReturnType<typeof readSpokenPhrase>["rows"] = [];
  const words = said.map((word): { word: string; row: number | null } => ({ word, row: null }));
  let from = 0;

  for (const [at, [, end]] of places.entries()) {
    const next = places[at + 1]?.[0];
    // Between two names the cut falls after the longest day said after the first, else right
    // after it.
    const dated = (cut: number) => {
      const last = wordOf(said[cut - 1]!);

      if (!dayWords.has(last) && !/\d/.test(last)) return false;
      const day = read(from, cut);

      return day.length === 1 && day[0]!.expiryDate !== null;
    };
    const cut =
      next === undefined
        ? said.length
        : (Array.from({ length: next - end }, (_, k) => next - k).find(dated) ?? end);
    const [row, ...more] = read(from, cut);
    // A name that goes on after an "and" with an amount ("macaroni and two onions") is two foods.
    const joined =
      /[^\p{L}\p{M}]/u.test(foods[at]!) &&
      readSpokenPhrase(foods[at]!, locale, units, { known })
        .rows.slice(1)
        .some((part) => part.amount !== null);
    const name =
      row && more.length === 0 && !joined && asNamed(row.name, names[at]!, locale, units);

    if (!name) return null;
    rows.push({ ...row, name });
    let last = cut;

    while (last > end && joins(last - 1)) last -= 1;
    for (const word of words.slice(startOf(from, cut), last)) word.row = at;
    from = cut;
  }

  return { rows, words };
}

/** Words of the phrase, from `at` up to `end`. */
interface Span {
  at: number;
  end: number;
}

/** A food said: the model's name and its place in the answer. Taken back ("two eggs, no wait") it
 * is no row, and said twice (`unsure`) its amount and date may be the other's. */
interface Place extends Span {
  food: string;
  order: number;
  loose: boolean;
  takenBack?: boolean;
  unsure?: boolean;
}

/** A word without the pause after it. */
const withoutPause = (word: string) => word.replace(/(?<![,.;،؛、。])[,.;،؛、。]+$/u, "");

/** A French or Italian "d'" or "l'" before a word ("d'oeufs"). */
const ELIDED = /(?<!\p{L})[dl]['’](?=\p{L})/giu;

/** A text apart from its case, spaces, hyphens, other punctuation and elided articles. */
const lettersOf = (text: string) =>
  text
    .replace(ELIDED, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}%]/gu, "");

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

/** The phrase's words, what each is known as, and the reading of an amount. */
function hearingOf(text: string, locale: string, units: UnitsMap, known: Calendar | null) {
  const pauses = new Set(
    [...text.matchAll(new RegExp(pausesOf(locale), "giu"))].map(({ index }) => index)
  );
  const spoken = [...text.matchAll(/\S+/gu)];
  const said = spoken.map(([word]) => word);
  const words = said.map(wordOf);
  const ands = andsOf(locale);
  const pause = spoken.map(({ 0: word, index }) => pauses.has(index + word.length - 1));
  const isUnit = (word: string) => holdsFood(word, locale, units);
  const holds = words.map(isUnit);
  const article = words.map((word) => isArticle(word, locale));
  const partNumber = ofLocale(PART_NUMBERS, locale);
  const isWord = (word: string) =>
    spokenNumber(word, locale) !== null || (partNumber?.test(word) ?? false);
  const isNumber = (word: string) => /^[\d¼-¾⅐-⅞]/u.test(word) || isWord(word);
  const and = said.map((word) => ands.includes(word.toLowerCase()));
  const goesOn = (k: number) => k < words.length && !pause[k - 1] && !and[k];
  /** An article says a number where it stands alone, before a unit or before another number ("ein
   * bis zwei"), not before another word ("a nice", "grade A eggs"). */
  const isOne = (k: number) => {
    if (!goesOn(k + 1) || readSpokenPart(`1 ${words[k + 1]} ${FOOD}`, locale, units).unit)
      return true;
    for (let at = k + 1; goesOn(at); at++) if (isNumber(words[at]!)) return true;

    return false;
  };
  const number = words.map((word, k) => {
    const parts = word.split("-");

    if (article[k]) return isOne(k);

    return parts.some(isNumber) && parts.every((part) => isNumber(part) || ands.includes(part));
  });
  const lead = wordsIn(words, known?.leads ?? []);
  const ofs = ofLocale(OF, locale) ?? [];
  const corrections = (ofLocale(CORRECTIONS, locale)?.split(", ") ?? []).map((each) =>
    each.split(" ")
  );
  /** A word of a day, its lead-ins and the words joining its parts aside. */
  const day = wordsIn(words, [
    ...dayPhrases(known),
    ...(known?.other.map((other) => [other]) ?? []),
  ]);
  const correction = wordsIn(words, corrections);
  const ownWords = ofLocale(DEFAULT_INGREDIENT_WORDS, locale);
  const endings = spellingRules(null, ownWords ? { [locale]: ownWords } : {});
  const of = words.map((word) => ofs.includes(word));
  /** Read with a stand-in for the food, so no word of its name is taken for an amount. */
  const read = (from: number, to: number, after: boolean) => {
    const amount = said.slice(from, to).map(withoutPause);

    return readSpokenPart((after ? [FOOD, ...amount] : [...amount, FOOD]).join(" "), locale, units);
  };

  return {
    said,
    words,
    known,
    /** Whether a word is the other with an ending of the language: a Finnish "-t" makes no Dutch
     * "uit" of "ui". */
    otherForm: (one: string, other: string) =>
      (one.startsWith(other) || other.startsWith(one)) && sameFood(one, other, endings),
    number,
    article,
    isUnit,
    holds,
    pause,
    and,
    of,
    lead,
    /** A word that alone is never a food. */
    noFood: words.map((word, k) => lead[k]! || isWord(word)),
    /** A word the reading knows as something else than a food. */
    taken: words.map(
      (word, k) => isWord(word) || lead[k]! || day[k]! || correction[k]! || and[k]! || of[k]!
    ),
    day,
    correction,
    corrections,
    /** The amount the words say before a food, or after one, null where they say more. */
    amount: (from: number, to: number, after = false) => {
      const { name, amount, unit } = read(from, to, after);
      const left = name.split(/\s+/).map(wordOf);

      if (amount === null || left.pop() !== FOOD) return null;
      // Only "of" and the container before it may be left ("loaf of").
      if (left.length && !(ofs.includes(left.pop()!) && left.every(isUnit) && left.length < 2))
        return null;
      // Of a range in digits ("2 or 3") the reading keeps one number.
      for (let k = from + 1; k < to; k++)
        if (number[k] && read(after ? from : k, after ? k : to, after).amount === amount)
          return null;

      return { at: from, end: to, amount, unit };
    },
  };
}

type Hearing = ReturnType<typeof hearingOf>;

/** Finds where a name is said: its own words, or `loose` those words in another form ("egg" for
 * "eggs"), a hyphen parting words as a space does; those in the model's order first. */
function placeFinder({ words, noFood, taken, holds, of, otherForm }: Hearing) {
  const partsOf = (text: string) =>
    text
      .split(/[\s-]+/)
      .map(lettersOf)
      .filter(Boolean);
  const said = words.map(partsOf);
  const endFrom = (at: number, name: readonly string[], loose: boolean) => {
    let end = at;

    for (let k = 0; k < name.length; end++) {
      const parts = said[end] ?? [];
      const fits = parts.every((part, i) => {
        const word = name[k + i];

        return part === word || (loose && word && !taken[end] && otherForm(part, word));
      });

      if (!parts.length || !fits) return null;
      k += parts.length;
    }

    return (loose ? taken : noFood).slice(at, end).every(Boolean) ? null : end;
  };

  return (food: string, order: number, loose: boolean, places: readonly Place[]): Place[] => {
    const name = partsOf(food);
    const inOrder = ({ at }: Span) =>
      places.every((place) => place.order === order || place.order < order === place.at < at);

    /** A unit before "of", or right before a food the model named first, measures that food. */
    const isMeasure = (place: Span) =>
      of[place.end] || (!inOrder(place) && places.some(({ at }) => at === place.end));

    return words
      .flatMap((_, at) => {
        const end = endFrom(at, name, loose);
        const free = places.every((place) => at >= place.end || end! <= place.at);

        return end !== null && free ? [{ food, order, loose, at, end }] : [];
      })
      .filter((place) => !holds[place.at] || !isMeasure(place))
      .sort((a, b) => Number(inOrder(b)) - Number(inOrder(a)));
  };
}

/** The amount right before `at`, from the first number that reads whole, no earlier than `floor`.
 * An article counts only before a unit ("a litre of milk"). */
function amountBefore({ number, article, amount }: Hearing, at: number, floor: number) {
  for (let k = floor; k < at; k++) {
    const said = number[k] && !(article[k] && k + 1 === at) ? amount(k, at) : null;

    if (said) return said;
  }

  return null;
}

/** Where each food is said, in phrase order. Longer names choose first, so a name inside another
 * keeps its own place, and units last. */
function placesOf(foods: readonly string[], heard: Hearing) {
  const { words, corrections, isUnit } = heard;
  const find = placeFinder(heard);
  const places: Place[] = [];
  const saidAt = ({ at, end }: Span) => lettersOf(words.slice(at, end).join(""));
  /** Everywhere the same words are said, but not inside another food. */
  const sayingsOf = (place: Place) => {
    const others = places.filter((other) => saidAt(other) !== saidAt(place));

    return find(words.slice(place.at, place.end).join(" "), place.order, false, others)
      .map(({ at, end }): Place => ({ ...place, at, end }))
      .sort((a, b) => a.at - b.at);
  };
  const names = foods
    .map((food, order) => ({ food: asSpoken(food), order }))
    .sort(
      (a, b) =>
        Number(isUnit(wordOf(a.food))) - Number(isUnit(wordOf(b.food))) ||
        lettersOf(b.food).length - lettersOf(a.food).length
    );

  for (const { food, order } of names) {
    const exact = find(food, order, false, places);
    const loose = exact.length ? [] : find(food, order, true, places);
    // Two words it may be ("uit" and "uien" for "ui") say neither.
    const [place] = loose.every((one) => saidAt(one) === saidAt(loose[0]!))
      ? [...exact, ...loose]
      : [];

    if (place) places.push(place);
  }
  // A food said again after a correction is taken back where it was said before.
  for (const place of places) {
    const again = sayingsOf(place).find(({ at }) => at >= place.end);

    if (!again) continue;
    const floor = Math.max(...places.map(({ end }) => end).filter((end) => end <= again.at));
    const start = amountBefore(heard, again.at, floor)?.at ?? again.at;

    // A lone "no" takes back only right before the food: "no milk" is no correction.
    place.takenBack = corrections.some((phrase) =>
      words.some((_, k) => {
        const end = k + phrase.length;

        return (
          k >= floor &&
          saysAt(words, k, phrase) &&
          (end === start || (phrase.length > 1 && end < start))
        );
      })
    );
    if (place.takenBack && !places.some(({ at }) => at === again.at)) places.push(again);
  }
  for (const place of places)
    place.unsure = sayingsOf(place).some((one) => !places.some(({ at }) => at === one.at));

  return places.filter((place) => !(place.loose && place.unsure)).sort((a, b) => a.at - b.at);
}

/** The longest day said from `at` on, no later than `limit`: after a pause only with a lead-in,
 * and over one only up to the part's end ("until December 24, 2027"). */
function dayFrom({ words, pause, and, of, lead, known }: Hearing, at: number, limit: number) {
  // Behind "of" it is where the food is from ("leche del lunes").
  if (!known || of[at] || (pause[at - 1] && !lead[at])) return null;

  for (let end = limit; end > at; end--) {
    const over = pause.slice(at, end - 1).includes(true);
    const whole = end === words.length || pause[end - 1] || and[end];

    if (over && !whole && !/^\d{4}$/.test(words[end - 1]!)) continue;
    const date = dateSaid(words.slice(0, end), at, known);

    if (date) return { at, end, date };
  }

  return null;
}

/** What is said after a food up to `limit`: where its own words end, and its day, right after its
 * name or the amount there. */
function sayingAfter(heard: Hearing, { end }: Span, limit: number) {
  const { pause, and, amount } = heard;
  let to = end;

  while (to < limit && !pause[to - 1] && !and[to]) to++;
  for (let k = end; k <= to; k++) {
    const day = k < limit ? dayFrom(heard, k, limit) : null;

    if (day && (k === end || amount(end, k, true))) return { to: k, day };
  }

  return { to, day: null };
}

/** The names found in the phrase as rows, whatever else it says: an amount or date only where it
 * reads whole and no word beside it may change it. */
function readFound(foods: readonly string[], heard: Hearing, dated: boolean) {
  const { said, words, pause, and, number } = heard;
  const places = placesOf(foods, heard);
  const nextAt = (k: number) => places[k + 1]?.at ?? words.length;
  const after = places.map((place, k) => sayingAfter(heard, place, nextAt(k)));
  /** An amount alone before a pause ("two, eggs"), but not between two: there it may be the food's
   * before it ("milk, 2 litres, eggs"). */
  const paused = (at: number) => {
    let start = at - 1;

    while (start > 0 && !pause[start - 1] && !and[start - 1]) start--;
    const said = pause[at - 1] && !pause[start - 1] ? amountBefore(heard, at, start) : null;

    return said?.at === start ? said : null;
  };
  const before = places.map(({ at }, k) => {
    const from = k ? (after[k - 1]!.day?.end ?? places[k - 1]!.end) : 0;
    const floor = Math.max(from, pause.lastIndexOf(true, at - 1) + 1);
    const amount = amountBefore(heard, at, floor) ?? paused(at);
    const start = amount?.at ?? at;
    const correction = heard.corrections.find((said) => saysAt(words, start - said.length, said));
    // "two, no wait, three eggs": the amount the correction takes back.
    const dismissed =
      amount && correction ? amountBefore(heard, start - correction.length, from) : null;

    // Between two foods without a pause it may be either's ("milk 2 litres eggs").
    const either =
      start === places[k - 1]?.end && !pause[start - 1] && amount?.unit && !heard.of[at - 1];

    return { amount: either ? null : amount, start, dismissed };
  });
  const pieces = places.map((place, k) => {
    const { to, day } = after[k]!;
    const next = before[k + 1]?.start ?? words.length;
    // Any word after a day may make it another one ("until Friday, the week after"), but for an
    // "and" with the next food.
    const rest = day ? words.slice(day.end, next) : [];
    const joined =
      before[k + 1] &&
      day &&
      and[day.end] &&
      ![...pause.slice(day.end, next), ...and.slice(day.end + 1, next)].includes(true);
    const own = to > place.end && to <= next ? heard.amount(place.end, to, true) : null;

    return {
      place,
      amount: before[k]!.amount ?? own,
      day: joined || place.takenBack || !rest.some(Boolean) ? day : null,
    };
  });
  const mark = (spans: ReadonlyArray<Span | null>) => {
    const marked = words.map(() => false);

    for (const span of spans) if (span) marked.fill(true, span.at, span.end);

    return marked;
  };
  const read = mark(pieces.flatMap(({ place, amount, day }) => [place, amount, day]));
  // One number left over between a food and the ones beside it cancels its amount and date, a word
  // of a day its date.
  const kept = pieces.map(({ place, amount, day }, k) => {
    const own = before[k]!.dismissed;
    const next = before[k + 1]?.dismissed;
    // The next food's only where it starts a part: "two eggs or three, no wait" is about the eggs.
    const nexts = next && (pause[next.at - 1] || and[next.at - 1]) ? next : null;
    const explained = mark([own, nexts]);
    const left = (known: readonly boolean[]) =>
      known.some(
        (is, at) =>
          is && !read[at] && !explained[at] && at >= (places[k - 1]?.end ?? 0) && at < nextAt(k)
      );
    // A correction before anything but the next food is about this one ("two eggs, no wait, none").
    const start = before[k + 1]?.start;
    const corrected = heard.correction.lastIndexOf(true, (start ?? words.length) - 1);
    const cancelled =
      place.unsure || left(number) || (corrected >= place.end && corrected + 1 !== start);
    // Behind words left over a day without a lead-in may be another ("I bought milk today").
    const bought =
      day &&
      !heard.lead[day.at] &&
      words.slice(0, place.at).some((word, at) => word && !read[at] && !and[at]);

    return {
      place,
      amount: cancelled ? null : amount,
      day: cancelled || bought || left(heard.day) ? null : day,
    };
  });
  const standing = kept.filter(({ place }) => !place.takenBack);
  const usedBy = standing.map(({ place, amount, day }) =>
    mark([place, amount, dated ? day : null])
  );

  return {
    rows: standing.map(({ place, amount, day }) => {
      const name = said.slice(place.at, place.end).map(withoutPause).join(" ");

      return {
        // "de l'eau" is eau, unless the model named it so.
        name: place.food.search(ELIDED) === 0 ? name : name.replace(/^[dl]['’](?=\p{L})/iu, ""),
        amount: amount?.amount ?? null,
        unit: amount?.unit ?? null,
        expiryDate: dated ? (day?.date ?? null) : null,
      };
    }),
    words: said.map((word, k) => {
      const row = usedBy.findIndex((used) => used[k]);

      return { word, row: row < 0 ? null : row };
    }),
  };
}

/** The model's names as rows, with the amounts and dates code reads around them, and the phrase's
 * words, each with the place of the row read from it or null. Not `dated`, no row holds a day. */
export function checkSpokenFoods(
  foods: readonly string[],
  phrase: string,
  locale: string,
  units: UnitsMap,
  now = new Date(),
  dated = true
) {
  const text = asSpoken(phrase);
  const said = text.split(/\s+/).filter(Boolean);
  const known = calendarOf(locale, units, now);
  const whole = readWhole(foods, said, locale, units, known);
  const found = () => readFound(foods, hearingOf(text, locale, units, known), dated);

  if (!whole) return found();

  if (dated || whole.rows.every(({ expiryDate }) => expiryDate === null)) return whole;
  // Read whole, a day's words are its food's: only the other reading tells them apart.
  const { words } = found();

  return {
    rows: whole.rows.map((row) => ({ ...row, expiryDate: null })),
    words: whole.words.map((word, k) => (words[k]!.row === null ? { ...word, row: null } : word)),
  };
}
