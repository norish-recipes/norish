import type { UnitsMap } from "@norish/config/zod/server-config";

import { PantryIngredientAddSchema } from "../contracts/zod/pantry";
import { addDays, dateKey, writeDateKey } from "./helpers";
import { storedUnit } from "./ingredient-line";
import { catalogueLanguagesFor } from "./ingredient-names";
import { roundPantryAmount } from "./pantry";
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

/** Commas, points and semicolons, but not a decimal's comma or point between two digits. */
const PAUSES = /(?<!\d)[,.]|[,.](?!\d)|[;،、。]/u;

/** The locale's entry of a table keyed by catalogue language. */
const ofLocale = <T>(table: Readonly<Record<string, T>>, locale: string) =>
  catalogueLanguagesFor(locale)
    .map((language) => table[language])
    .find((entry) => entry !== undefined);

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
    .split(PAUSES)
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
  amount?: number | null;
  unit?: string | null;
  when?: string | null;
  date?: string | null;
}

/** A text's words, apart from case and punctuation: "Milk,eggs." is milk, eggs; "1,5" stays one. */
export const spokenWords = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:(?<=\d)[.,]\d+)?/gu) ?? [];

/** The phrase's words, each marking where a part of the plain reading starts. */
function phraseWords(phrase: string, locale: string) {
  const ands = andsOf(locale);

  return withHalves(phrase, locale)
    .split(PAUSES)
    .flatMap((part) =>
      spokenWords(part).map((word, at, all) => ({
        word,
        starts: at === 0 || (ands.includes(word) && spokenNumber(all[at - 1]!, locale) === null),
      }))
    );
}

/** The number a word says, its digits in front ("500g", "20th") or a number word; the article
 * says none. */
function saidNumber(word: string, locale: string): number | null {
  const digits = /^\d+(?:[.,]\d+)?/.exec(word)?.[0];

  if (digits) return Number(digits.replace(",", "."));

  return ofLocale(ARTICLES, locale)?.split(" ").includes(word) ? null : spokenNumber(word, locale);
}

/** Where `run` stands in `words` within [from, to) and outside `apart`, or -1. */
function runAt(
  words: readonly string[],
  run: readonly string[],
  [from, to]: readonly [number, number],
  same: (said: string, given: string) => boolean,
  apart: readonly [number, number] = [0, 0]
) {
  for (let at = from; run.length > 0 && at + run.length <= to; at++) {
    const clear = at + run.length <= apart[0] || at >= apart[1];

    if (clear && run.every((word, k) => same(words[at + k]!, word))) return at;
  }

  return -1;
}

/** The months `when` names, 1 to 12, in the language's long, short and in-date forms. */
function monthsOf(when: readonly string[], locale: string): number[] {
  const styles: Intl.DateTimeFormatOptions[] = [
    { month: "long" },
    { month: "short" },
    { day: "numeric", month: "long" },
  ];
  const formsOf = (month: number) =>
    styles.flatMap((style) =>
      new Intl.DateTimeFormat(locale, { ...style, timeZone: "UTC" })
        .formatToParts(new Date(Date.UTC(2026, month - 1, 1)))
        .flatMap((part) => (part.type === "month" ? spokenWords(part.value) : []))
    );

  return Array.from({ length: 12 }, (_, at) => at + 1).filter((month) =>
    formsOf(month).some((form) => when.includes(form))
  );
}

/** The date `when` says: a day like today or tomorrow counted from today, a weekday alone the
 * first such day, and with a day number, a month or "next" the model's date where it agrees with
 * each. Undefined where `when` says none of these or the model's date disagrees. */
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
  const next = when.some((word) => ofLocale(NEXT, locale)?.split(" ").includes(word));

  if (weekday.length + months.length + numbers.length === 0) return undefined;
  if (!next && months.length + numbers.length === 0)
    return weekday.length === 1
      ? days.find((day) => day.weekday.toLowerCase() === weekday[0])?.date
      : undefined;
  const today = days[0]!.date;

  if (!given || !DateStringSchema.safeParse(given).success || given < (next ? `${today}~` : today))
    return undefined;
  const named = writeDateKey(given, locale, { weekday: "long" }).toLowerCase();
  const [, month, day] = given.split("-").map(Number);
  const agrees =
    weekday.every((name) => name === named) &&
    months.every((one) => one === month) &&
    numbers.every((one) => one === day);

  return agrees ? given : undefined;
}

/** A row as a typed add takes it. */
const SpokenRowSchema = PantryIngredientAddSchema.options[0].pick({
  name: true,
  amount: true,
  unit: true,
  expiryDate: true,
});

/**
 * The model's answer as rows, or null where any food fails. The model decides where each food's
 * name starts and ends and which words are its day; what was said decides the rest:
 * - each name is a run of the phrase's words, the runs apart and in the order said;
 * - every food of the plain reading has a word in one of those runs;
 * - a food's clause reaches from the food before it to the one after it, split at the last
 *   pause or "and" between them, else before the first number there;
 * - a number in the clause is the amount, the unit is words of the clause, `when` is a run of it;
 * - the row passes the schema a typed add does.
 * `days` are the calendar the model was shown.
 */
export function checkSpokenFoods(
  foods: readonly SpokenFood[],
  phrase: string,
  days: readonly SpokenDay[],
  units: UnitsMap,
  locale: string
) {
  const said = phraseWords(phrase, locale);
  const words = said.map(({ word }) => word);
  const runs: Array<[number, number]> = [];

  for (const { food } of foods) {
    const name = spokenWords(food);
    const at = runAt(words, name, [runs.at(-1)?.[1] ?? 0, words.length], sameFood);

    if (at < 0) return null;
    runs.push([at, at + name.length]);
  }
  const named = new Set(runs.flatMap(([from, to]) => words.slice(from, to)));
  const plain = readSpokenPhrase(phrase, locale, units);

  if (runs.length === 0 || !plain.every(({ name }) => spokenWords(name).some((w) => named.has(w))))
    return null;
  // Each split between two foods: the last part's start between them, else their first number.
  const splits = runs.slice(1).map(([next], at) => {
    const gap = Array.from({ length: next - runs[at]![1] }, (_, k) => runs[at]![1] + k);
    const start = [...gap, next].reverse().find((k) => said[k]!.starts);

    return start ?? gap.find((k) => saidNumber(words[k]!, locale) !== null) ?? next;
  });

  const rows = foods.map((food, at) => {
    const run = runs[at]!;
    const clause = [splits[at - 1] ?? 0, splits[at] ?? words.length] as const;
    const when = spokenWords(food.when ?? "");
    const whenAt = runAt(words, when, clause, (a, b) => a === b, run);
    const whenRun = [whenAt, whenAt + when.length] as const;

    if (when.length > 0 && whenAt < 0) return null;
    const expiryDate =
      when.length > 0 ? dateSaid(when, food.date, days, locale) : food.date ? undefined : null;
    const own = words.slice(...clause).flatMap((word, k) => {
      const index = clause[0] + k;
      const inRun = (range: readonly [number, number]) => index >= range[0] && index < range[1];

      return inRun(run) || inRun(whenRun) ? [] : [[index, word] as const];
    });
    const number = own.map(([, word]) => saidNumber(word, locale)).find((one) => one !== null);
    const unitWords = spokenWords(food.unit ?? "");
    // A unit stands right after an amount word ("two litres", "a loaf") or in it ("500g").
    const amountWord = (word = "") => /^\d/.test(word) || spokenNumber(word, locale) !== null;
    const unitSaid = own.some(([index, word]) => {
      const tail = word.replace(/^\d+(?:[.,]\d+)?/, "");
      const from =
        tail !== word && tail !== ""
          ? [tail, ...words.slice(index + 1)]
          : amountWord(words[index - 1])
            ? words.slice(index)
            : [];

      return unitWords.length <= from.length && unitWords.every((one, k) => from[k] === one);
    });

    // Where the clause says no number, the model's may not be one said for another food.
    const elsewhere = words.some(
      (word, index) =>
        (index < clause[0] || index >= clause[1]) &&
        food.amount != null &&
        saidNumber(word, locale) === food.amount
    );

    if (expiryDate === undefined || (unitWords.length > 0 && !unitSaid)) return null;
    if (number === undefined && elsewhere) return null;
    const amount = number ?? food.amount;
    const row = {
      name: food.food.trim(),
      amount: amount == null ? null : roundPantryAmount(amount),
      unit: unitWords.length > 0 ? storedUnit(food.unit!.trim(), units) : null,
      expiryDate,
    };

    return SpokenRowSchema.safeParse(row).success ? row : null;
  });

  return rows.every((row) => row !== null) ? rows : null;
}
