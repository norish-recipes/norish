import type { UnitsMap } from "@norish/config/zod/server-config";

import { PantryIngredientAddSchema } from "../contracts/zod/pantry";
import { addDays, dateKey, writeDateKey } from "./helpers";
import { catalogueLanguagesFor } from "./ingredient-names";
import { readPantryText } from "./pantry-text";
import { DEFAULT_INGREDIENT_WORDS, sameFood } from "./spelling-keys";
import { DateStringSchema } from "./validation/schemas";

/** Spoken numbers from one to twelve, by language, each number's forms between commas; an article
 * that means one counts as one. Korean counts after the food and Arabic agrees with it: no list. */
const NUMBER_WORDS: Readonly<Record<string, string>> = {
  en: "one a an, two, three, four, five, six, seven, eight, nine, ten, eleven, twelve",
  nl: "een één, twee, drie, vier, vijf, zes, zeven, acht, negen, tien, elf, twaalf",
  de: "ein eine einen eins, zwei, drei, vier, fünf, sechs, sieben, acht, neun, zehn, elf, zwölf",
  fr: "un une, deux, trois, quatre, cinq, six, sept, huit, neuf, dix, onze, douze",
  es: "un una uno, dos, tres, cuatro, cinco, seis, siete, ocho, nueve, diez, once, doce",
  it: "un uno una, due, tre, quattro, cinque, sei, sette, otto, nove, dieci, undici, dodici",
  pt: "um uma, dois duas, três, quatro, cinco, seis, sete, oito, nove, dez, onze, doze",
  da: "en et, to, tre, fire, fem, seks, syv, otte, ni, ti, elleve, tolv",
  no: "en ei ett, to, tre, fire, fem, seks, sju, åtte, ni, ti, elleve, tolv",
  sv: "en ett, två, tre, fyra, fem, sex, sju, åtta, nio, tio, elva, tolv",
  fi: "yksi, kaksi, kolme, neljä, viisi, kuusi, seitsemän, kahdeksan, yhdeksän, kymmenen, yksitoista, kaksitoista",
  pl: "jeden jedna jedno, dwa dwie, trzy, cztery, pięć, sześć, siedem, osiem, dziewięć, dziesięć, jedenaście, dwanaście",
  cs: "jeden jedna jedno, dva dvě, tři, čtyři, pět, šest, sedm, osm, devět, deset, jedenáct, dvanáct",
  ru: "один одна одно, два две, три, четыре, пять, шесть, семь, восемь, девять, десять, одиннадцать, двенадцать",
  uk: "один одна одне, два дві, три, чотири, пʼять п'ять, шість, сім, вісім, девʼять дев'ять, десять, одинадцять, дванадцять",
  bg: "един една едно, два две, три, четири, пет, шест, седем, осем, девет, десет, единадесет, дванадесет",
};

/** The forms of one that are also the article: they count as one in a plain reading, but say no
 * amount of their own to check the model's against. */
const ARTICLES: Readonly<Record<string, string>> = {
  en: "a an",
  nl: "een",
  de: "ein eine einen",
  fr: "un une",
  es: "un una",
  it: "un uno una",
  pt: "um uma",
  da: "en et",
  no: "en ei ett",
  sv: "en ett",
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

/** Commas, points and semicolons, but not a decimal's between two digits, nor the point of a day
 * before its month where the language writes one ("18. Dezember"). */
function pausesOf(locale: string) {
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(0);
  const months = /\d\./.test(day) ? monthNames(locale).flat() : [];
  const month = months.length ? String.raw`|\s*(?:${months.join("|")})(?![\p{L}\p{M}])` : "";

  return new RegExp(String.raw`(?<!\d)[,.]|,(?!\d)|\.(?!\d${month})|[;،、。]`, "iu");
}

/** A word's number: digits, or a spoken number of the locale. */
export function spokenNumber(word: string, locale: string): number | null {
  if (/^\d+$/.test(word)) return Number(word);
  const numbers = ofLocale(NUMBER_WORDS, locale)?.split(", ") ?? [];
  const at = numbers.findIndex((forms) => forms.split(" ").includes(word.toLowerCase()));

  return at < 0 ? null : at + 1;
}

/** A spoken half as a decimal: "one and a half litres" is "1.5 litres". */
function withHalves(text: string, locale: string): string {
  const half = ofLocale(HALF_AFTER, locale);
  const whole = ofLocale(ONE_AND_A_HALF, locale) ?? [];
  const numbers = ofLocale(NUMBER_WORDS, locale)?.replaceAll(",", "").split(" ") ?? [];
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

/** A spoken phrase as foods: each part read as the Pantry's field reads a typed text. */
export function readSpokenPhrase(phrase: string, locale: string, units: UnitsMap) {
  return partsOf(phrase, locale)
    .map((part) => readPantryText(withDigits(part, locale), locale, units))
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

/** One food of the On-device Model's answer, as its schema gives it: `when` the words said for
 * its date. */
export interface SpokenFood {
  food: string;
  when?: string | null;
  date?: string | null;
}

/** A text's words, apart from case and punctuation: "Milk,eggs." is milk, eggs; "1,5" stays one. */
export const spokenWords = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:(?<=\d)[.,]\d+)?/gu) ?? [];

/** The phrase's words, each with its pause and its part of the plain reading; an "and" that
 * splits two parts is in neither (-1). */
function phraseWords(phrase: string, locale: string) {
  const ands = andsOf(locale);
  let part = -1;
  let fresh = true;

  return withHalves(phrase, locale)
    .split(pausesOf(locale))
    .flatMap((text, pause) => {
      fresh = true;

      return spokenWords(text).map((word, at, all) => {
        if (ands.includes(word) && (at === 0 || spokenNumber(all[at - 1]!, locale) === null)) {
          fresh = true;

          return { word, pause, part: -1 };
        }
        if (fresh) part += 1;
        fresh = false;

        return { word, pause, part };
      });
    });
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);

/** A word that makes a weekday the one after the coming one. */
const isNext = (word: string, locale: string) =>
  ofLocale(NEXT, locale)?.split(" ").includes(word) ?? false;

/** The number a word says, its digits in front ("500g", "20th") or a number word; the article
 * says none. */
function saidNumber(word: string, locale: string): number | null {
  const digits = /^\d+(?:[.,]\d+)?/.exec(word)?.[0];

  if (digits) return Number(digits.replace(",", "."));

  return ofLocale(ARTICLES, locale)?.split(" ").includes(word) ? null : spokenNumber(word, locale);
}

/** The months `when` names, 1 to 12. */
const monthsOf = (when: readonly string[], locale: string) =>
  monthNames(locale).flatMap((forms, at) =>
    forms.some((form) => when.includes(form)) ? [at + 1] : []
  );

/** The date `when` says: a day like today or tomorrow counted from today, a weekday alone the
 * first such day, and with a day number, a month, a year or "next" the model's date where it
 * agrees with each. Undefined where `when` says none of these or the model's date disagrees. */
function dateSaid(
  when: readonly string[],
  given: string | null | undefined,
  days: readonly SpokenDay[],
  locale: string
): string | undefined {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const ahead = days.find(
    (_, day) => spokenWords(relative.format(day, "day")).join(" ") === when.join(" ")
  );

  if (ahead) return ahead.date;
  const weekdays = [...new Set(days.map((day) => day.weekday.toLowerCase()))];
  const weekday = weekdays.filter((name) => when.includes(name));
  const months = monthsOf(when, locale);
  const numbers = when.flatMap((word) => {
    const day = /^\d{1,2}(?!\d)/.exec(word)?.[0];

    return day && monthsOf([word], locale).length === 0 ? [Number(day)] : [];
  });
  const years = when.filter((word) => /^\d{4}$/.test(word)).map(Number);
  const next = when.some((word) => isNext(word, locale));
  const dated = months.length + numbers.length + years.length;

  if (weekday.length + dated === 0) return undefined;
  if (!next && dated === 0)
    return weekday.length === 1
      ? days.find((day) => day.weekday.toLowerCase() === weekday[0])?.date
      : undefined;
  const today = days[0]!.date;

  if (!given || !DateStringSchema.safeParse(given).success || given < (next ? `${today}~` : today))
    return undefined;
  const named = writeDateKey(given, locale, { weekday: "long" }).toLowerCase();
  const [year, month, day] = given.split("-").map(Number);
  const agrees =
    weekday.every((name) => name === named) &&
    months.every((one) => one === month) &&
    numbers.every((one) => one === day) &&
    years.every((one) => one === year);

  return agrees ? given : undefined;
}

/** A word that names a day: a weekday, a one-word day like tomorrow, a month, a year or "next". */
function isDayWord(word: string, days: readonly SpokenDay[], locale: string) {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const named = (day: number) => spokenWords(relative.format(day, "day")).join(" ") === word;

  return (
    /^\d{4}$/.test(word) ||
    isNext(word, locale) ||
    monthsOf([word], locale).length > 0 ||
    days.some(({ weekday }, day) => weekday.toLowerCase() === word || named(day))
  );
}

/** A row as a typed add takes it. */
const SpokenRowSchema = PantryIngredientAddSchema.options[0].pick({
  name: true,
  amount: true,
  unit: true,
  expiryDate: true,
});

/** The model's answer as rows, or null where any food fails. The model marks each name and day
 * by its words; what was said around them decides the rest. `days` is the calendar it was shown. */
export function checkSpokenFoods(
  foods: readonly SpokenFood[],
  phrase: string,
  days: readonly SpokenDay[],
  units: UnitsMap,
  locale: string
) {
  const said = phraseWords(phrase, locale);
  const wordOf = (k: number) => said[k]?.word ?? "";
  const taken = new Set<number>();
  const amountWord = (k: number) =>
    /^\d/.test(wordOf(k)) || spokenNumber(wordOf(k), locale) !== null;
  // Where `run` stands from `from` to `to`, within one pause and apart from the places taken; it
  // crosses an "and" but not into a part that starts with an amount ("and two onions").
  const place = (run: string[], from: number, to: number, same = sameFood) => {
    for (let at = from; run.length > 0 && at + run.length <= to; at++) {
      const here = run.map((_, k) => at + k);
      const fits = (k: number, n: number) =>
        !taken.has(k) &&
        said[k]!.pause === said[at]!.pause &&
        (n === 0 || said[k - 1]!.part === said[k]!.part || !amountWord(k)) &&
        same(wordOf(k), run[n]!);

      if (here.every(fits)) return (here.forEach((k) => taken.add(k)), here);
    }

    return [];
  };
  const names: number[][] = [];
  const startOf = (at: number) => names[at]?.[0] ?? said.length;
  const endOf = (at: number) => (names[at]?.at(-1) ?? -1) + 1;

  for (const { food } of foods)
    names.push(place(spokenWords(food), endOf(names.length - 1), said.length));
  const whens = foods.map(({ when }, at) =>
    when?.trim() ? place(spokenWords(when), endOf(at - 1), startOf(at + 1), (a, b) => a === b) : []
  );
  const covered = new Set([...taken].map((k) => said[k]!.part));
  const missed = foods.some(
    ({ when }, at) => !names[at]!.length || (when?.trim() && !whens[at]!.length)
  );

  if (!foods.length || missed || said.some(({ part }) => part >= 0 && !covered.has(part)))
    return null;
  const dayWord = (word: string) => isDayWord(word, days, locale);
  const claimed = new Set<number>();
  const rows = foods.map((food, at) => {
    const [first, last] = [names[at]![0]!, names[at]!.at(-1)!];
    const free = (of: number) => (k: number) => !taken.has(k) && said[k]!.part === said[of]!.part;
    // The words between two foods of one part go to the later one.
    const ends = said[startOf(at + 1)]?.part === said[last]!.part;
    const before = range(endOf(at - 1), first).filter(free(first));
    let after = ends ? [] : range(last + 1, startOf(at + 1)).filter(free(last));
    let when = whens[at]!;

    // No `when`: the words after the name from the first day word, or with a date also a number.
    const from = after.findIndex(
      (k) => dayWord(wordOf(k)) || (!!food.date && /^\d/.test(wordOf(k)))
    );

    if (!when.length && from >= 0) [when, after] = [after.slice(from), after.slice(0, from)];
    when.forEach((k) => taken.add(k));
    const amount = before.some(amountWord) || !amountWord(after[0] ?? -1) ? before : after;
    const number = amount.find(amountWord) ?? -1;
    const text = [...amount, ...names[at]!].map(wordOf).join(" ");
    const { amount: read, unit } = readPantryText(withDigits(text, locale), locale, units);
    const expiryDate =
      when.length || food.date ? dateSaid(when.map(wordOf), food.date, days, locale) : null;
    claimed.add(number);
    // The reading takes the number as the amount, and a "20th" only with a unit in it ("500g").
    const took = number < 0 || (read !== null && (unit || !/^\d+\p{L}/u.test(wordOf(number))));

    if (!took || expiryDate === undefined) return null;
    const row = { name: food.food.trim(), amount: read, unit, expiryDate };

    return SpokenRowSchema.safeParse(row).success ? row : null;
  });
  // Any number besides each food's amount, and any day word outside the days.
  const stray = said.some(
    ({ word }, k) =>
      !taken.has(k) && (dayWord(word) || (!claimed.has(k) && saidNumber(word, locale) !== null))
  );

  return !stray && rows.every((row) => row !== null) ? rows : null;
}
