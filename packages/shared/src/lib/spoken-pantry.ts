import type { UnitsMap } from "@norish/config/zod/server-config";

import { PantryIngredientNameSchema } from "../contracts/zod/pantry";
import { addDays, dateKey } from "./helpers";
import { storedUnit } from "./ingredient-line";
import { catalogueLanguagesFor } from "./ingredient-names";
import { isHoldablePantryAmount, roundPantryAmount } from "./pantry";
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

/** The phrase in parts at its pauses and at the language's "and", but not an "and" after a bare
 * number; a trailing "and" makes no part. */
function partsOf(phrase: string, locale: string): string[] {
  const ands = [
    ...(ofLocale(DEFAULT_INGREDIENT_WORDS, locale)?.together ?? []),
    ...(ofLocale(SPOKEN_AND, locale) ?? []),
  ];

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
export interface SpokenDay {
  date: string;
  weekday: string;
}

/** Today on this device's clock first, and the days of the next two weeks, as lines of `weekday
 * and date: YYYY-MM-DD` in the app's language, so the model looks a date up. */
export function spokenCalendar(now: Date, locale: string) {
  const zone = { timeZone: "UTC" } as const;
  const said = new Intl.DateTimeFormat(locale, {
    ...zone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const weekday = new Intl.DateTimeFormat(locale, { ...zone, weekday: "long" });
  const days: SpokenDay[] = Array.from({ length: SPOKEN_CALENDAR_DAYS }, (_, day) => {
    const date = dateKey(addDays(now, day));

    return { date, weekday: weekday.format(new Date(`${date}T00:00:00Z`)) };
  });
  const lines = days.map(({ date }, day) => {
    const shown = said.format(new Date(`${date}T00:00:00Z`));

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

const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Whether every word of `food` is a word of the phrase, plurals counted. */
function phraseHolds(phrase: string, food: string): boolean {
  const said = wordsOf(phrase);

  return wordsOf(food).every((word) => said.some((one) => sameFood(word, one)));
}

/** A food's date: a weekday said is looked up here, as the model often picks the day before;
 * other words keep the model's date. Undefined where it is no date the phrase holds. */
function dateOf({ when, date }: SpokenFood, phrase: string, days: readonly SpokenDay[]) {
  if (!when?.trim()) return date == null ? null : undefined;
  const said = wordsOf(phrase);
  const words = wordsOf(when);

  if (!words.every((word) => said.includes(word))) return undefined;
  const named = days.find((day) => words.includes(day.weekday.toLowerCase()))?.date ?? date;
  const today = days[0]!.date;

  return named != null && DateStringSchema.safeParse(named).success && named >= today
    ? named
    : undefined;
}

/** The model's answer as rows, each unit the household's own as a typed one's is; null where any
 * food fails: no foods, a name or a day the phrase doesn't hold, an amount no entry holds, a date
 * before today. `days` are the calendar the model was shown. */
export function checkSpokenFoods(
  foods: readonly SpokenFood[],
  phrase: string,
  days: readonly SpokenDay[],
  units: UnitsMap
) {
  const rows = foods.map((food) => {
    const name = PantryIngredientNameSchema.safeParse(food.food);
    const amount = food.amount == null ? null : roundPantryAmount(food.amount);
    const expiryDate = dateOf(food, phrase, days);

    if (!name.success || !phraseHolds(phrase, name.data) || !isHoldablePantryAmount(amount))
      return null;

    return expiryDate === undefined
      ? null
      : { name: name.data, amount, unit: storedUnit(food.unit?.trim(), units), expiryDate };
  });

  return rows.length > 0 && rows.every((row) => row !== null) ? rows : null;
}
