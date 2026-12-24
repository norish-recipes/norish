import type { UnitsMap } from "@norish/config/zod/server-config";

import type { Calendar } from "./spoken-pantry";
import { sameFood } from "./spelling-keys";
import {
  andsOf,
  asSpoken,
  calendarOf,
  dateSaid,
  FOOD,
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

/** The names as rows where they explain every word, else null. Each name's words are cut from the
 * phrase and read as the plain reading reads them, which must name the food as the model did. */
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
  const read = (from: number, to: number) => {
    let start = from;

    while (start < to && (ands.includes(wordOf(said[start]!)) || wordOf(said[start]!) === ""))
      start += 1;

    return readSpokenPhrase(said.slice(start, to).join(" "), locale, units, { known, piece: true });
  };

  if (!places) return null;
  // A day ends in one of these or a digit: no other cut needs reading for one.
  const dayWords = new Set(["", ...dayPhrases(known).map((day) => day.at(-1)!)]);
  const rows = [];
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
        .slice(1)
        .some((part) => part.amount !== null);
    const name =
      row && more.length === 0 && !joined && asNamed(row.name, names[at]!, locale, units);

    if (!name) return null;
    rows.push({ ...row, name });
    from = cut;
  }

  return rows;
}

/** Words of the phrase, from `at` up to `end`. */
interface Span {
  at: number;
  end: number;
}

/** A food said: its name, and whether it was taken back ("two eggs, no wait"). */
interface Place extends Span {
  name: string;
  takenBack?: boolean;
}

/** A word without the pause after it. */
const withoutPause = (word: string) => word.replace(/(?<![,.;،؛、。])[,.;،؛、。]+$/u, "");

/** A text apart from its case, spaces, hyphens, other punctuation and a French or Italian "d'" or
 * "l'" ("d'oeufs" is oeufs). */
const lettersOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/(?<!\p{L})[dl]['’](?=\p{L})/gu, "")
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
  const partNumber = ofLocale(PART_NUMBERS, locale);
  const isWord = (word: string) =>
    spokenNumber(word, locale) !== null || (partNumber?.test(word) ?? false);
  const isNumber = (word: string) => /^[\d¼-¾⅐-⅞]/u.test(word) || isWord(word);
  const number = words.map((word) => {
    const parts = word.split("-");

    return parts.some(isNumber) && parts.every((part) => isNumber(part) || ands.includes(part));
  });
  const lead = wordsIn(words, known?.leads ?? []);
  const ofs = ofLocale(OF, locale) ?? [];
  const isUnit = (word: string) => Object.hasOwn(units, normalizeUnit(word, units));
  const corrections = (ofLocale(CORRECTIONS, locale)?.split(", ") ?? []).map((each) =>
    each.split(" ")
  );
  /** A word of a day, its lead-ins and the words joining its parts aside. */
  const day = wordsIn(words, [
    ...(known?.relative.map((one) => one.words) ?? []),
    ...(known?.weekdays.flat() ?? []),
    ...(known?.months.flat().map((month) => [month]) ?? []),
    ...(known?.other.map((other) => [other]) ?? []),
  ]);
  const correction = wordsIn(words, corrections);
  /** How many words at the end are "of" and the container before it ("loaf of"). */
  const contained = (before: readonly string[]) => {
    const container = before.at(-2) ?? "";
    const holds = isUnit(container) || (ofLocale(CONTAINERS, locale) ?? []).includes(container);

    if (!ofs.includes(before.at(-1) ?? "")) return 0;

    return holds ? 2 : 1;
  };
  /** Read with a stand-in for the food, so no word of its name is taken for an amount. */
  const read = (from: number, to: number, after: boolean) => {
    const amount = said.slice(from, to).map(withoutPause);

    return readSpokenPart((after ? [FOOD, ...amount] : [...amount, FOOD]).join(" "), locale, units);
  };

  return {
    said,
    words,
    known,
    number,
    /** A pause after the word; a dash on its own is one too. */
    pause: spoken.map(
      ({ 0: word, index }, k) =>
        pauses.has(index + word.length - 1) || (words[k + 1] === "" && !ands.includes(said[k + 1]!))
    ),
    and: said.map((word) => ands.includes(word.toLowerCase())),
    lead,
    /** A word that alone is never a food. */
    noFood: words.map((word, k) => lead[k]! || isWord(word)),
    /** A word the reading knows as something else than a food. */
    taken: words.map(
      (word, k) =>
        number[k]! ||
        lead[k]! ||
        day[k]! ||
        correction[k]! ||
        isUnit(word) ||
        [...ands, ...ofs, ...(known?.fill ?? [])].includes(word)
    ),
    day,
    corrections,
    contained,
    /** The amount the words say before a food, or after one, null where they say more. */
    amount: (from: number, to: number, after = false) => {
      const { name, amount, unit } = read(from, to, after);
      const left = name.split(/\s+/).map(wordOf);

      if (amount === null || left.pop() !== FOOD || contained(left) !== left.length) return null;
      // Of a range in digits ("2 or 3") the reading keeps one number.
      for (let k = from + 1; k < to; k++)
        if (number[k] && read(after ? from : k, after ? k : to, after).amount === amount)
          return null;

      return { at: from, end: to, amount, unit };
    },
  };
}

type Hearing = ReturnType<typeof hearingOf>;

/** Finds where a name's exact letters are said first, in whole words from `from` on, apart from
 * the places before. A known word joins in only as the name's own: "melk en" is no "melken". */
function placeFinder({ words, noFood, taken }: Hearing) {
  const said = words.map(lettersOf);
  const partsOf = (text: string) => text.split(/[\s-]+/).map(wordOf);

  return (food: string, places: readonly Span[], from = 0): Place | undefined => {
    const name = lettersOf(food);
    const own = partsOf(food);

    for (let at = from; at < words.length; at++) {
      let letters = said[at]!;
      let end = at + 1;

      while (letters !== "" && letters !== name && name.startsWith(letters) && end < words.length)
        letters += said[end++]!;
      const free = places.every((place) => end <= place.at || at >= place.end);
      const isOwn = (word: string, k: number) =>
        !taken[at + k] || partsOf(word).every((part) => own.includes(part));

      if (letters !== name || !free || noFood.slice(at, end).every(Boolean)) continue;
      if (words.slice(at, end).every(isOwn)) return { name: food, at, end };
    }

    return undefined;
  };
}

/** Finds where a name is said in another form ("egg" for "eggs"), as the words said there. */
function otherForm({ words, taken }: Hearing, food: string, places: readonly Span[]) {
  const name = food.split(/\s+/).map(wordOf).filter(Boolean);
  const at = words.findIndex(
    (_, from) =>
      name.some((_, k) => !taken[from + k]) &&
      places.every((place) => from + name.length <= place.at || from >= place.end) &&
      name.every((word, k) => {
        const said = words[from + k];

        return said === word || (said && !taken[from + k] && sameFood(said, word));
      })
  );
  const end = at + name.length;

  return at < 0 ? undefined : { name: words.slice(at, end).join(" "), at, end };
}

/** The amount right before `at`, from the first number that reads whole, no earlier than `floor`. */
function amountBefore({ number, amount }: Hearing, at: number, floor: number) {
  for (let k = floor; k < at; k++) {
    const said = number[k] ? amount(k, at) : null;

    if (said) return said;
  }

  return null;
}

/** Where each food is said, in phrase order: exact names before other forms and longer ones first,
 * so a name inside another keeps its own place. A food said again after a correction is taken back where it was said before. */
function placesOf(foods: readonly string[], heard: Hearing): Place[] {
  const { words, corrections } = heard;
  const find = placeFinder(heard);
  const places: Place[] = [];

  const longestFirst = foods
    .map((food) => asSpoken(food))
    .sort((a, b) => lettersOf(b).length - lettersOf(a).length);
  const unplaced = longestFirst.filter((food) => {
    const place = find(food, places);

    if (place) places.push(place);

    return !place;
  });

  for (const food of unplaced) {
    const place = otherForm(heard, food, places);

    if (place) places.push(place);
  }
  for (const place of [...places]) {
    const others = places.filter(({ name }) => lettersOf(name) !== lettersOf(place.name));
    const again = find(place.name, others, place.end);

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

  return places.sort((a, b) => a.at - b.at);
}

/** The longest day said from `at` on, no later than `limit`: after a pause only with a lead-in,
 * and over one only up to the part's end ("until December 24, 2027"). */
function dayFrom({ words, pause, and, lead, known }: Hearing, at: number, limit: number) {
  if (!known || (pause[at - 1] && !lead[at])) return null;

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

/** The names found in the phrase as rows, whatever else it says. */
function readFound(foods: readonly string[], heard: Hearing) {
  const { said, words, pause, and, number } = heard;
  const places = placesOf(foods, heard);
  const nextAt = (k: number) => places[k + 1]?.at ?? words.length;
  const after = places.map((place, k) => sayingAfter(heard, place, nextAt(k)));
  const before = places.map(({ at }, k) => {
    const from = k ? (after[k - 1]!.day?.end ?? places[k - 1]!.end) : 0;
    // Over a pause an amount may be the food's before it: only the first food takes one.
    const floor = k ? Math.max(from, pause.lastIndexOf(true, at - 1) + 1) : from;
    const amount = amountBefore(heard, at, floor);
    const start = amount?.at ?? at - heard.contained(words.slice(floor, at));
    const correction = heard.corrections.find((said) => saysAt(words, start - said.length, said));
    // "two, no wait, three eggs": the amount the correction takes back.
    const dismissed =
      amount && correction ? amountBefore(heard, start - correction.length, from) : null;

    return { amount, start, dismissed, from };
  });
  const pieces = places.map((place, k) => {
    const { to, day } = after[k]!;
    const next = before[k + 1]?.start ?? words.length;
    // Any word straight after a day may make it another one ("until Friday next week").
    const stands = day && (day.end === next || pause[day.end - 1] || and[day.end]);
    const own = to > place.end && to <= next ? heard.amount(place.end, to, true) : null;

    return { place, amount: before[k]!.amount ?? own, day: stands ? day : null };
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
    const { dismissed: next = null, from = 0 } = before[k + 1] ?? {};
    // The next food's only where it starts a part: "two eggs or three, no wait" is about the eggs.
    const nexts =
      next && (next.at === from || pause[next.at - 1] || and[next.at - 1]) ? next : null;
    const explained = mark([own, nexts]);
    const left = (known: readonly boolean[]) =>
      known.some(
        (is, at) =>
          is && !read[at] && !explained[at] && at >= (places[k - 1]?.end ?? 0) && at < nextAt(k)
      );
    const numberLeft = left(number);

    return {
      place,
      amount: numberLeft ? null : amount,
      day: numberLeft || left(heard.day) ? null : day,
    };
  });
  const standing = kept.filter(({ place }) => !place.takenBack);
  const used = mark(standing.flatMap(({ place, amount, day }) => [place, amount, day]));

  return {
    rows: standing.map(({ place, amount, day }) => ({
      name: said.slice(place.at, place.end).map(withoutPause).join(" "),
      amount: amount?.amount ?? null,
      unit: amount?.unit ?? null,
      expiryDate: day?.date ?? null,
    })),
    words: said.map((word, k) => ({ word, used: used[k]! })),
  };
}

/** The model's names as rows, with the amounts and dates code reads around them, and the words of
 * the phrase (hesitations dropped), each `used` where a row was read from it. Names that explain
 * every word are read whole; else each food found stands and the other words are left over. */
export function checkSpokenFoods(
  foods: readonly string[],
  phrase: string,
  locale: string,
  units: UnitsMap,
  now = new Date()
) {
  const text = asSpoken(phrase);
  const said = text.split(/\s+/).filter(Boolean);
  const known = calendarOf(locale, units, now);
  const rows = readWhole(foods, said, locale, units, known);

  if (rows) return { rows, words: said.map((word) => ({ word, used: true })) };

  return readFound(foods, hearingOf(text, locale, units, known));
}
