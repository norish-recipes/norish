import type { UnitsMap } from "@norish/config/zod/server-config";

import { PantryIngredientAddSchema } from "../contracts/zod/pantry";
import { addDays, dateKey, writeDateKey } from "./helpers";
import { catalogueLanguagesFor } from "./ingredient-names";
import { readPantryText } from "./pantry-text";
import { DEFAULT_INGREDIENT_WORDS, sameFood } from "./spelling-keys";
import { normalizeUnit } from "./unit-localization";
import { DateStringSchema } from "./validation/schemas";

/** Spoken numbers from one to twelve, by language, each number's forms between commas; a form of
 * one marked * is the article, one in a plain reading but no number said. Korean and Arabic: none. */
const NUMBER_WORDS: Readonly<Record<string, string>> = {
  en: "one a* an*, two, three, four, five, six, seven, eight, nine, ten, eleven, twelve",
  nl: "een* één, twee, drie, vier, vijf, zes, zeven, acht, negen, tien, elf, twaalf",
  de: "ein* eine* einen* eins, zwei, drei, vier, fünf, sechs, sieben, acht, neun, zehn, elf, zwölf",
  fr: "un* une*, deux, trois, quatre, cinq, six, sept, huit, neuf, dix, onze, douze",
  es: "un* una* uno, dos, tres, cuatro, cinco, seis, siete, ocho, nueve, diez, once, doce",
  it: "un* uno* una*, due, tre, quattro, cinque, sei, sette, otto, nove, dieci, undici, dodici",
  pt: "um* uma*, dois duas, três, quatro, cinco, seis, sete, oito, nove, dez, onze, doze",
  da: "en* et*, to, tre, fire, fem, seks, syv, otte, ni, ti, elleve, tolv",
  no: "en* ei* ett*, to, tre, fire, fem, seks, sju, åtte, ni, ti, elleve, tolv",
  sv: "en* ett*, två, tre, fyra, fem, sex, sju, åtta, nio, tio, elva, tolv",
  fi: "yksi, kaksi, kolme, neljä, viisi, kuusi, seitsemän, kahdeksan, yhdeksän, kymmenen, yksitoista, kaksitoista",
  pl: "jeden jedna jedno, dwa dwie, trzy, cztery, pięć, sześć, siedem, osiem, dziewięć, dziesięć, jedenaście, dwanaście",
  cs: "jeden jedna jedno, dva dvě, tři, čtyři, pět, šest, sedm, osm, devět, deset, jedenáct, dvanáct",
  ru: "один одна одно, два две, три, четыре, пять, шесть, семь, восемь, девять, десять, одиннадцать, двенадцать",
  uk: "один одна одне, два дві, три, чотири, пʼять п'ять, шість, сім, вісім, девʼять дев'ять, десять, одинадцять, дванадцять",
  bg: "един една едно, два две, три, четири, пет, шест, седем, осем, девет, десет, единадесет, дванадесет",
};

/** Words that make a weekday the one after the coming one, or later. */
const NEXT: Readonly<Record<string, string>> = {
  en: "next",
  nl: "volgende volgend komende",
  de: "nächste nächsten nächster kommende kommenden",
  fr: "prochain prochaine",
  es: "próximo próxima siguiente",
  it: "prossimo prossima",
  pt: "próximo próxima",
  da: "næste",
  no: "neste",
  sv: "nästa",
  fi: "ensi seuraava",
  pl: "przyszły przyszła przyszłą następny następna następną",
  cs: "příští",
  ru: "следующий следующая следующую",
  uk: "наступний наступна наступну",
  bg: "следващия следващата",
  ko: "다음",
  ar: "القادم القادمة",
};

/** The day after tomorrow where the language's own relative days call it "in 2 days". */
const DAY_AFTER_TOMORROW: Readonly<Record<string, string>> = { en: "day after tomorrow" };

/** A spoken half after a number, by language; French names the unit first ("un kilo et demi"). */
const HALF_AFTER: Readonly<Record<string, { unit?: boolean; words: string }>> = {
  en: { words: String.raw`\s+and\s+a\s+half` },
  nl: { words: String.raw`\s+en\s+een\s+halve?` },
  de: { words: "einhalb" },
  fr: { unit: true, words: String.raw`\s+et\s+demie?` },
};

/** Words for one and a half. */
const ONE_AND_A_HALF: Readonly<Record<string, readonly string[]>> = {
  nl: ["anderhalf", "anderhalve"],
  de: ["anderthalb"],
};

/** Spoken "and"s besides the typed field's: those join written lines in every language at once, so
 * Czech "a" would split English ones, and Korean writes 및 but says 그리고. */
const SPOKEN_AND: Readonly<Record<string, readonly string[]>> = { cs: ["a"], ko: ["그리고"] };

/** The locale's entry of a table keyed by catalogue language. */
const ofLocale = <T>(table: Readonly<Record<string, T>>, locale: string) =>
  catalogueLanguagesFor(locale)
    .map((language) => table[language])
    .find((entry) => entry !== undefined);

/** Each month's words, 1 to 12, in the language's long, short and in-date forms. */
function monthNames(locale: string): string[][] {
  const styles: Intl.DateTimeFormatOptions[] = [
    { month: "long" },
    { month: "short" },
    { day: "numeric", month: "long" },
  ];

  return Array.from({ length: 12 }, (_, month) =>
    styles.flatMap((style) =>
      new Intl.DateTimeFormat(locale, { ...style, timeZone: "UTC" })
        .formatToParts(new Date(Date.UTC(2026, month, 1)))
        .flatMap((part) => (part.type === "month" ? spokenWords(part.value) : []))
    )
  );
}

/** Commas, points and semicolons, but not a decimal's between two digits, the point of a day
 * before its month where the language writes one ("18. Dezember"), nor that ending "18.12.". */
function pausesOf(locale: string) {
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(0);
  const months = /\d\./.test(day) ? monthNames(locale).flat() : [];
  const month = months.length ? String.raw`|\s*(?:${months.join("|")})(?![\p{L}\p{M}])` : "";

  return new RegExp(
    String.raw`(?<!\d)[,.]|,(?!\d)|(?<!\d\.\d{1,2})\.(?!\d${month})|[;،、。]`,
    "iu"
  );
}

/** Dates in digits: "2026-12-18", "18.12.2026", "18.12." and "18/12", but not a fraction ("3/4"). */
const DIGIT_DATES =
  /(?<![\d.,/-])(?:\d{4}-\d\d?-\d\d?|\d\d?([./-])\d\d?\1\d{2,4}|\d\d?\.\d\d?\.(?!\d)|(?![1-7]\/[2-8](?!\d))\d\d?\/\d\d?)(?![\d/-])/gu;

/** "2 % milk" as "2% milk". */
const withPercent = (text: string) => text.replace(/(\d)\s+%/gu, "$1%");

/** Each number's forms, one to twelve, without the article's mark. */
const numberForms = (locale: string) =>
  (ofLocale(NUMBER_WORDS, locale)?.split(", ") ?? []).map((forms) =>
    forms.replaceAll("*", "").split(" ")
  );

/** The language's articles that mean one. */
const articlesOf = (locale: string) =>
  (ofLocale(NUMBER_WORDS, locale)?.split(/[\s,]+/) ?? []).flatMap((form) =>
    form.endsWith("*") ? [form.slice(0, -1)] : []
  );

/** A word's number: digits, or a spoken number of the locale. */
export function spokenNumber(word: string, locale: string): number | null {
  if (/^\d+$/.test(word)) return Number(word);
  const at = numberForms(locale).findIndex((forms) => forms.includes(word.toLowerCase()));

  return at < 0 ? null : at + 1;
}

/** A spoken half as a decimal: "one and a half litres" is "1.5 litres". */
function withHalves(text: string, locale: string): string {
  const half = ofLocale(HALF_AFTER, locale);
  const whole = ofLocale(ONE_AND_A_HALF, locale) ?? [];
  const numbers = numberForms(locale).flat();
  const end = String.raw`(?=[\s,.;]|$)`;
  const plain = whole.length
    ? text.replace(new RegExp(`(?<=^|\\s)(?:${whole.join("|")})${end}`, "giu"), "1.5")
    : text;

  if (!half) return plain;
  const unit = half.unit ? String.raw`(\s+[^\s,.;]+)?` : "()";
  const pattern = new RegExp(
    String.raw`(?<=^|\s)(\d+|${numbers.join("|")})${unit}${half.words}${end}`,
    "giu"
  );

  return plain.replace(pattern, (said, number: string, unitWord: string | undefined) => {
    const value = spokenNumber(number, locale);

    return value === null ? said : `${value + 0.5}${unitWord ?? ""}`;
  });
}

/** The language's spoken "and"s. */
const andsOf = (locale: string) => [
  ...(ofLocale(DEFAULT_INGREDIENT_WORDS, locale)?.together ?? []),
  ...(ofLocale(SPOKEN_AND, locale) ?? []),
];

/** The phrase in parts at its pauses and at the language's "and", but not an "and" after a bare
 * number; a trailing "and" makes no part. */
function partsOf(phrase: string, locale: string): string[] {
  const ands = andsOf(locale);

  return phrase
    .split(pausesOf(locale))
    .flatMap((part) => {
      const parts: string[][] = [[]];

      for (const word of withHalves(part.trim(), locale).split(/\s+/)) {
        const before = parts.at(-1)!.at(-1);
        const number = before !== undefined && spokenNumber(before, locale) !== null;

        if (ands.includes(word.toLowerCase()) && !number) parts.push([]);
        else parts.at(-1)!.push(word);
      }

      return parts.map((each) => each.join(" "));
    })
    .filter((part) => part !== "");
}

/** A spoken number at the front as its digits, so the field's reading takes it as the amount. */
function withDigits(part: string, locale: string): string {
  const [first = "", ...rest] = part.split(" ");
  const number = spokenNumber(first, locale);

  return number === null || rest.length === 0 ? part : [String(number), ...rest].join(" ");
}

/** The field's reading of a part, where a date in digits the field doesn't read as its date ends
 * the name instead of being read as an amount. */
function readPart(part: string, locale: string, units: UnitsMap) {
  const reading = readPantryText(part, locale, units);
  const dates = part.match(DIGIT_DATES) ?? [];

  if (reading.expiryDate !== null || dates.length === 0) return reading;
  const rest = readPantryText(part.replace(DIGIT_DATES, " ").trim(), locale, units);

  return { ...rest, name: [rest.name, ...dates].join(" ").trim() };
}

/** A spoken phrase as foods: each part read as the Pantry's field reads a typed text. */
export function readSpokenPhrase(phrase: string, locale: string, units: UnitsMap) {
  return partsOf(withPercent(phrase), locale)
    .map((part) => readPart(withDigits(part, locale), locale, units))
    .filter(({ name }) => name.trim() !== "");
}

/** The days the On-device Model is shown, today first. */
export const SPOKEN_CALENDAR_DAYS = 14;

/** One day of the calendar the On-device Model is shown. */
interface SpokenDay {
  date: string;
  weekday: string;
}

/** Today on this device's clock first, and the days of the next two weeks, as lines of `weekday
 * and date: YYYY-MM-DD` in the app's language, so the model looks a date up. */
export function spokenCalendar(now: Date, locale: string) {
  const days: SpokenDay[] = Array.from({ length: SPOKEN_CALENDAR_DAYS }, (_, day) => {
    const date = dateKey(addDays(now, day));

    return { date, weekday: writeDateKey(date, locale, { weekday: "long" }) };
  });
  const lines = days.map(({ date }, day) => {
    const shown = writeDateKey(date, locale, { weekday: "long", day: "numeric", month: "long" });

    return `${shown}${day === 0 ? " (today)" : ""}: ${date}`;
  });

  return { days, calendar: lines.join("\n") };
}

/** One food of the On-device Model's answer, as its schema gives it. */
export interface SpokenFood {
  food: string;
  date?: string | null;
}

/** A text's words, apart from case and punctuation: "Milk,eggs." is milk, eggs; "1,5" and "2%"
 * stay one. */
export const spokenWords = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:(?<=\d)[.,]\d+)?(?:(?<=\d)%)?/gu) ?? [];

/** A word said, with its pause and its part of the plain reading; -1 for an "and" that splits. */
interface SaidWord {
  word: string;
  pause: number;
  part: number;
}

/** The phrase's words, each with its pause and its part of the plain reading. */
function phraseWords(phrase: string, locale: string): SaidWord[] {
  const ands = andsOf(locale);
  const said: SaidWord[] = [];
  let part = -1;

  withHalves(phrase, locale)
    .split(pausesOf(locale))
    .forEach((text, pause) => {
      let fresh = true;

      for (const [at, word] of spokenWords(text).entries()) {
        const before = at > 0 ? said.at(-1)!.word : "";
        const splits = ands.includes(word) && (at === 0 || spokenNumber(before, locale) === null);

        if (fresh && !splits) part += 1;
        fresh = splits;
        said.push({ word, pause, part: splits ? -1 : part });
      }
    });

  return said;
}

/** A word an amount starts with: digits, a number word or the article. */
const startsAmount = (word: string | undefined, locale: string) =>
  word !== undefined && (/^\d/.test(word) || spokenNumber(word, locale) !== null);

/** A number said: digits in front ("500g", "2%") or a number word, not the article. */
const isNumberSaid = (word: string, locale: string) =>
  /^\d/.test(word) || (!articlesOf(locale).includes(word) && spokenNumber(word, locale) !== null);

/** The days a phrase can name, from the calendar the model was shown. */
interface SpokenDays {
  days: readonly SpokenDay[];
  /** Each day's weekday, as words ("sexta", "feira"). */
  weekdays: string[][];
  months: string[][];
  /** Days like tomorrow, as words, longest first. */
  relative: Array<{ words: string[]; date: string }>;
  locale: string;
  units: UnitsMap;
}

function spokenDays(days: readonly SpokenDay[], locale: string, units: UnitsMap): SpokenDays {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const relative = days.map(({ date }, day) => ({
    words: spokenWords(format.format(day, "day")),
    date,
  }));
  const twoDays = ofLocale(DAY_AFTER_TOMORROW, locale);

  if (twoDays && days[2]) relative.push({ words: twoDays.split(" "), date: days[2].date });

  return {
    days,
    weekdays: days.map(({ weekday }) => spokenWords(weekday)),
    months: monthNames(locale),
    relative: relative.sort((a, b) => b.words.length - a.words.length),
    locale,
    units,
  };
}

const isYear = (word: string) => /^\d{4}$/.test(word);
const isOrdinal = (word: string) =>
  /^(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th|e|er|re|ème|ste|de|º|ª)$/u.test(word);
const isNext = (word: string, locale: string) =>
  ofLocale(NEXT, locale)?.split(" ").includes(word) ?? false;
/** The month a word names, 1 to 12, or 0. */
const monthOf = (word: string, known: SpokenDays) =>
  known.months.findIndex((forms) => forms.includes(word)) + 1;

const saidAt = (words: readonly string[], at: number, day: readonly string[]) =>
  day.every((word, k) => words[at + k] === word);

/** The relative day said from `at`, its longest form. */
const relativeAt = (words: readonly string[], at: number, known: SpokenDays) =>
  known.relative.find(({ words: day }) => saidAt(words, at, day));

/** The weekday said from `at`, as its words. */
const weekdayAt = (words: readonly string[], at: number, known: SpokenDays) =>
  known.weekdays.find((day) => saidAt(words, at, day));

/** How many words from `at` name a day: a relative day, a weekday, a month, "next", a year, an
 * ordinal, or a bare day number with a month at most one word away and no unit after it. */
function dayWordAt(words: readonly string[], at: number, known: SpokenDays): number {
  const word = words[at];
  const day = relativeAt(words, at, known)?.words ?? weekdayAt(words, at, known);

  if (word === undefined) return 0;
  if (day) return day.length;
  const nearMonth = [-2, -1, 1, 2].some((k) => monthOf(words[at + k] ?? "", known) > 0);
  const unit = normalizeUnit(words[at + 1] ?? "", known.units);
  const named =
    monthOf(word, known) > 0 ||
    isNext(word, known.locale) ||
    isYear(word) ||
    isOrdinal(word) ||
    (/^\d{1,2}$/.test(word) && nearMonth && !Object.hasOwn(known.units, unit));

  return named ? 1 : 0;
}

/** Where the words name a day: from its first day word on to its last, with at most one other
 * word, never a number, between two. */
function daySpan(words: readonly string[], known: SpokenDays) {
  const from = words.findIndex((_, at) => dayWordAt(words, at, known) > 0);

  if (from < 0) return null;
  let to = from + dayWordAt(words, from, known);

  for (;;) {
    const gap = dayWordAt(words, to, known) > 0 ? 0 : 1;
    const next = dayWordAt(words, to + gap, known);

    if (next === 0 || (gap === 1 && isNumberSaid(words[to]!, known.locale))) return { from, to };
    to += gap + next;
  }
}

/** The date the day's words say: a relative day or a weekday alone from the calendar, anything with
 * a number, month, year or "next" only where `given` agrees with each. Undefined where they don't. */
function dateSaid(
  day: readonly string[],
  given: string | null | undefined,
  known: SpokenDays
): string | undefined {
  const whole = known.relative.find(({ words }) => words.join(" ") === day.join(" "));

  if (whole) return whole.date;
  if (day.some((_, at) => relativeAt(day, at, known))) return undefined;
  const weekdays = day.flatMap((_, at) => weekdayAt(day, at, known)?.join(" ") ?? []);
  const months = day.map((word) => monthOf(word, known)).filter((month) => month > 0);
  const numbers = day.flatMap((word) => {
    const number = /^\d{1,2}(?!\d)/.exec(word)?.[0];

    return number && monthOf(word, known) === 0 ? [Number(number)] : [];
  });
  const years = day.filter(isYear).map(Number);
  const next = day.some((word) => isNext(word, known.locale));
  const dated = months.length + numbers.length + years.length;

  // A month needs its day in digits: one in letters ("the twenty fifth") isn't read.
  if (weekdays.length + dated === 0 || (months.length > 0 && numbers.length === 0)) return undefined;
  if (!next && dated === 0)
    return weekdays.length === 1
      ? known.days.find((_, at) => known.weekdays[at]!.join(" ") === weekdays[0])?.date
      : undefined;
  const today = known.days[0]!.date;

  if (!given || !DateStringSchema.safeParse(given).success) return undefined;
  if (next ? given <= today : given < today) return undefined;
  if (next && dated === 0 && !known.days.some(({ date }) => date === given)) return undefined;
  const named = spokenWords(writeDateKey(given, known.locale, { weekday: "long" })).join(" ");
  const [year, month, date] = given.split("-").map(Number);
  const agrees =
    weekdays.every((name) => name === named) &&
    months.every((one) => one === month) &&
    numbers.every((one) => one === date) &&
    years.every((one) => one === year);

  return agrees ? given : undefined;
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);

/** Step 1: each name's place in the words said, in order and apart, never over a pause nor into a
 * part that starts with an amount. Null where a name isn't there. */
function placeNames(foods: readonly SpokenFood[], said: readonly SaidWord[], locale: string) {
  const places: number[][] = [];

  for (const { food } of foods) {
    const name = spokenWords(food);
    const from = (places.at(-1)?.at(-1) ?? -1) + 1;
    const fits = (at: number) => (word: string, n: number) => {
      const k = at + n;
      const here = said[k];

      return (
        here !== undefined &&
        here.pause === said[at]!.pause &&
        (n === 0 || said[k - 1]!.part === here.part || !startsAmount(here.word, locale)) &&
        (here.word === word || sameFood(here.word, word))
      );
    };
    const at = range(from, said.length).find((start) => name.length > 0 && name.every(fits(start)));

    if (at === undefined) return null;
    places.push(range(at, at + name.length));
  }

  return places;
}

/** The words of each food: those before its name, the name, its own after it, and its day. */
interface FoodWords {
  front: number[];
  name: number[];
  own: number[];
  day: number[];
}

/** Step 2: the words after each name up to the next name, pause or "and" that splits, cut at the
 * day. What follows the day is the next food's front where that is in the same part, else none. */
function cutAfterNames(
  places: readonly number[][],
  said: readonly SaidWord[],
  known: SpokenDays
): FoodWords[] | null {
  const foods: FoodWords[] = [];
  let handed: number[] | null = null;

  for (const [at, name] of places.entries()) {
    const first = name[0]!;
    const last = name.at(-1)!;
    const next = places[at + 1]?.[0] ?? said.length;
    const samePart = (k: number) => said[k]!.part === said[last]!.part;
    const gap = range(last + 1, next).filter(samePart);
    const sharesPart = next < said.length && samePart(next);
    const span = daySpan(
      gap.map((k) => said[k]!.word),
      known
    );
    const [own, day, rest] = span
      ? [gap.slice(0, span.from), gap.slice(span.from, span.to), gap.slice(span.to)]
      : sharesPart
        ? [[], [], gap]
        : [gap, [], []];
    const previousEnd = places[at - 1]?.at(-1) ?? -1;
    const front =
      handed ?? range(previousEnd + 1, first).filter((k) => said[k]!.part === said[first]!.part);

    if (rest.length > 0 && !sharesPart) return null;
    foods.push({ front, name, own, day });
    handed = sharesPart ? rest : null;
  }

  return foods;
}

/** A row as a typed add takes it. */
const SpokenRowSchema = PantryIngredientAddSchema.options[0].pick({
  name: true,
  amount: true,
  unit: true,
  expiryDate: true,
});

/** The words said at these places. */
const wordsAt = (said: readonly SaidWord[], places: readonly number[]) =>
  places.map((k) => said[k]!.word);

/** Step 3: the amount's words, its front or else its own words where they start with a number,
 * and the plain reading of them before the name. Null for a number followed by "and". */
function amountOf(
  { front, name, own }: FoodWords,
  said: readonly SaidWord[],
  units: UnitsMap,
  locale: string
) {
  const fromOwn =
    !wordsAt(said, front).some((word) => startsAmount(word, locale)) &&
    startsAmount(wordsAt(said, own)[0], locale);
  const places = fromOwn ? own : front;

  if (wordsAt(said, places).some((word) => andsOf(locale).includes(word))) return null;
  const { amount, unit } = readPantryText(
    withDigits(wordsAt(said, [...places, ...name]).join(" "), locale),
    locale,
    units
  );

  return places.length ? { places, amount, unit } : { places, amount: null, unit: null };
}

/** Step 4: the date of the food's day words; without any, the model's date is ignored unless its
 * own words hold a number. Undefined where the date can't stand. */
function dateOf(
  food: SpokenFood,
  { own, day }: FoodWords,
  said: readonly SaidWord[],
  known: SpokenDays
) {
  if (day.length) return dateSaid(wordsAt(said, day), food.date, known);

  return food.date && wordsAt(said, own).some((word) => isNumberSaid(word, known.locale))
    ? undefined
    : null;
}

/** Step 5: every number around the name is its amount's one number, which the reading took, and
 * no day is said before the name. */
function explained(
  { front, own }: FoodWords,
  amount: NonNullable<ReturnType<typeof amountOf>>,
  said: readonly SaidWord[],
  known: SpokenDays
) {
  const numbers = [...front, ...own].filter((k) => isNumberSaid(said[k]!.word, known.locale));

  return (
    numbers.length <= 1 &&
    numbers.every((k) => amount.places.includes(k) && amount.amount !== null) &&
    daySpan(wordsAt(said, front), known) === null
  );
}

/** A name that starts with an amount ("2%" is none) or holds a day or a month. */
function nameSaysMore(words: readonly string[], known: SpokenDays) {
  const [first] = words;

  return (
    (startsAmount(first, known.locale) && !first!.endsWith("%")) ||
    words.some(
      (word, at) =>
        monthOf(word, known) > 0 || relativeAt(words, at, known) || weekdayAt(words, at, known)
    )
  );
}

/** Step 0: a part that names no food is the day of the food right before it ("Milk, best before
 * Friday"), where it is words before a day and no number. False where it can't be. */
function attachDayParts(places: readonly number[][], said: SaidWord[], known: SpokenDays) {
  const names = places.flat();
  const named = new Set(names.map((k) => said[k]!.part));
  const parts = new Set(said.map(({ part }) => part).filter((part) => part >= 0));

  return [...parts].every((part) => {
    if (named.has(part)) return true;
    const mine = range(0, said.length).filter((k) => said[k]!.part === part);
    const before = names.filter((k) => k < mine[0]!).at(-1);
    const words = wordsAt(said, mine);
    const span = daySpan(words, known);

    if (before === undefined || !span || span.to !== words.length) return false;
    if (words.slice(0, span.from).some((word) => isNumberSaid(word, known.locale))) return false;
    for (const k of mine) said[k] = { ...said[k]!, part: said[before]!.part };

    return true;
  });
}

/** The model's answer as rows, or null where anything said isn't explained. The model names each
 * food and its date; the words around each name decide its amount, unit and day. */
export function checkSpokenFoods(
  foods: readonly SpokenFood[],
  phrase: string,
  days: readonly SpokenDay[],
  units: UnitsMap,
  locale: string
) {
  const text = withPercent(phrase);

  if (text.search(DIGIT_DATES) >= 0) return null;
  const said = phraseWords(text, locale);
  const known = spokenDays(days, locale, units);
  const named = foods.map(({ food }) => ({ food: withPercent(food).trim() }));

  if (named.some(({ food }) => nameSaysMore(spokenWords(food), known))) return null;
  const places = foods.length ? placeNames(named, said, locale) : null;

  if (!places || !attachDayParts(places, said, known)) return null;
  const words = cutAfterNames(places, said, known);
  const rows = words?.map((each, at) => {
    const amount = amountOf(each, said, units, locale);
    const expiryDate = dateOf(foods[at]!, each, said, known);

    if (!amount || expiryDate === undefined || !explained(each, amount, said, known)) return null;
    const row = {
      name: named[at]!.food,
      amount: amount.amount,
      unit: amount.unit,
      expiryDate,
    };

    return SpokenRowSchema.safeParse(row).success ? row : null;
  });

  return rows?.every((row) => row !== null) ? rows : null;
}
