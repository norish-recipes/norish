import type { UnitsMap } from "@norish/config/zod/server-config";

import { addDays, dateKey } from "./helpers";
import { catalogueLanguagesFor } from "./ingredient-names";
import { readPantryText } from "./pantry-text";
import { DEFAULT_INGREDIENT_WORDS } from "./spelling-keys";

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
  hu: "egy*, két kettő, három, négy, öt, hat, hét, nyolc, kilenc, tíz, tizenegy, tizenkettő tizenkét",
  ru: "один одна одно, два две, три, четыре, пять, шесть, семь, восемь, девять, десять, одиннадцать, двенадцать",
  uk: "один одна одне, два дві, три, чотири, пʼять п'ять, шість, сім, вісім, девʼять дев'ять, десять, одинадцять, дванадцять",
  bg: "един една едно, два две, три, четири, пет, шест, седем, осем, девет, десет, единадесет, дванадесет",
};

/** Hesitations that are a word in no language here. */
const ANY_HESITATIONS = "uh uhh uhm hm hmm mmm хм мм ммм".split(" ");

/** The other hesitations by language, none of them a word there (German and French "eh" are). */
const HESITATIONS: Readonly<Record<string, string>> = {
  en: "um umm er erm eh",
  nl: "eh ehm euh",
  de: "äh ähm öh öhm",
  fr: "euh heu hum",
  es: "eh ehm em",
  it: "eh ehm",
  pt: "eh hã ãh ahn hum",
  da: "eh øh øhm",
  no: "eh ehm øh øhm",
  sv: "eh ehm öh öhm",
  fi: "eh öö ööö ööm öh",
  pl: "eh yy yyy ee eee",
  cs: "eh ehm ééé",
  hu: "eh öö ööö ööm",
  ru: "ээ эээ эм эмм",
  uk: "ее еее ем",
  bg: "ъъ ъъъ ъм",
  ar: "اه آه امم همم",
  ko: "음 으음 어 흠",
};

/** By language: the lead-ins to a day between commas, the words joining a day's parts ("until the
 * 20th"), and those making a weekday after them another ("next Friday"). None: no days. */
const DAY_WORDS: Readonly<Record<string, { leads: string; fill: string; other?: string }>> = {
  en: {
    leads: "best before, use by, until, till, before, by, expires, good until, good till",
    fill: "the on of",
    other: "next this last coming",
  },
  nl: {
    leads:
      "tot, tot en met, houdbaar tot, houdbaar tot en met, ten minste houdbaar tot, ten minste houdbaar tot en met, voor, te gebruiken tot, te gebruiken tot en met, uiterlijk",
    fill: "de op",
    other: "volgende komende deze vorige",
  },
  de: {
    leads: "bis, haltbar bis, mindestens haltbar bis, vor, verbrauchen bis",
    fill: "zum zu am den dem",
    other: "nächsten nächste nächster kommenden kommende diesen dieser letzten",
  },
  fr: {
    leads:
      "jusqu'à, jusqu'au, avant, à consommer avant, à consommer jusqu'au, à consommer de préférence avant",
    fill: "le",
    other: "ce prochain prochaine dernier",
  },
  es: {
    leads: "hasta, antes, consumir antes, consumir preferentemente antes, caduca, vence",
    fill: "el de del",
    other: "próximo próxima este pasado",
  },
  it: {
    leads: "fino a, fino al, entro, prima, scade, da consumarsi entro",
    fill: "il di del",
    other: "prossimo prossima questo scorso",
  },
  pt: {
    leads: "até, antes, validade, consumir até, consumir antes, vence",
    fill: "o a de do dia ao",
    other: "próxima próximo esta este passada passado",
  },
  da: {
    leads: "til, til og med, bedst før, holdbar til, holdbar til og med, senest, inden",
    fill: "den",
    other: "næste denne sidste",
  },
  no: {
    leads: "til, til og med, best før, holdbar til, holdbar til og med, senest, innen",
    fill: "den",
    other: "neste denne siste",
  },
  sv: {
    leads: "till, till och med, bäst före, hållbar till, hållbar till och med, senast, före",
    fill: "den",
    other: "nästa denna förra",
  },
  pl: { leads: "do", fill: "" },
  cs: { leads: "do", fill: "" },
  hu: { leads: "lejár, lejárat, fogyasztható", fill: "" },
  ru: { leads: "до", fill: "" },
  uk: { leads: "до", fill: "" },
  bg: { leads: "до", fill: "" },
  ar: { leads: "حتى", fill: "" },
};

/** A weekday's word speech may leave off: Portuguese "sexta" for "sexta-feira". */
const WEEKDAY_TAIL: Readonly<Record<string, string>> = { pt: "feira" };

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

/** Spoken "and"s besides the typed field's, which join written lines in every language at once:
 * Czech "a" and Spanish "e" would split other languages' names, and Korean says 그리고. */
const SPOKEN_AND: Readonly<Record<string, readonly string[]>> = {
  cs: ["a"],
  es: ["e"],
  ko: ["그리고"],
};

/** The locale's entry of a table keyed by catalogue language. */
export const ofLocale = <T>(table: Readonly<Record<string, T>>, locale: string) =>
  catalogueLanguagesFor(locale)
    .map((language) => table[language])
    .find((entry) => entry !== undefined);

/** A text's words, apart from case and punctuation: "Milk,eggs." is milk, eggs; "1,5" and "2%"
 * stay one. */
export const spokenWords = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:(?<=\d)[.,]\d+)?(?:(?<=\d)%)?/gu) ?? [];

/** A word as said, without its case and the punctuation around it: "Friday," is friday. */
export const wordOf = (word: string) =>
  /[\p{L}\p{N}](?:.*[\p{L}\p{N}%])?/su.exec(word.toLowerCase().replaceAll("’", "'"))?.[0] ?? "";

/** Each month's words, 1 to 12, in the language's long, short and in-date forms. A form in digits
 * (Bulgarian "12") is none: it would take the day's number for the month. */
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
        .flatMap((part) =>
          part.type === "month" ? spokenWords(part.value).filter((word) => /\D/.test(word)) : []
        )
    )
  );
}

/** Commas, points and semicolons, but not a decimal's between two digits, the point of a day
 * before its month where the language writes one ("18. Dezember"), nor that ending "18.12.". */
export function pausesOf(locale: string) {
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

/** Text as the reading takes it: Arabic-Indic digits (U+0660 on, Persian U+06F0 on) as 0 to 9,
 * then "2 % milk" as "2% milk". */
export const asSpoken = (text: string) =>
  text
    .replace(/[٠-٩۰-۹]/gu, (digit) => String(digit.codePointAt(0)! % 16))
    .replace(/(\d)\s+%/gu, "$1%");

/** Text as heard without the language's hesitations: the one place that drops them, before any
 * reading. Of the pauses beside one, one stays ("milk, uh, eggs" is "milk, eggs"). */
export function withoutHesitations(text: string, locale: string): string {
  const hesitations = [...ANY_HESITATIONS, ...(ofLocale(HESITATIONS, locale)?.split(" ") ?? [])];
  const words = text.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  const pause = /[,.;،؛、。]$/u;

  for (const word of words) {
    if (!hesitations.includes(wordOf(word))) kept.push(word);
    else if (kept.length && !pause.test(kept.at(-1)!))
      kept[kept.length - 1] += pause.exec(word)?.[0] ?? "";
  }

  return kept.length === words.length ? text : kept.join(" ");
}

/** Each number's forms, one to twelve, without the article's mark. */
const numberForms = (locale: string) =>
  (ofLocale(NUMBER_WORDS, locale)?.split(", ") ?? []).map((forms) =>
    forms.replaceAll("*", "").split(" ")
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

/** Whether a word is the article, which alone says no number for sure. */
export const isArticle = (word: string, locale: string) =>
  ofLocale(NUMBER_WORDS, locale)?.split(/,? /).includes(`${word}*`) ?? false;

/** The language's spoken "and"s. */
export const andsOf = (locale: string) => [
  ...(ofLocale(DEFAULT_INGREDIENT_WORDS, locale)?.together ?? []),
  ...(ofLocale(SPOKEN_AND, locale) ?? []),
];

/** The language's lead-ins to a day, each as its words. */
const leadsOf = (locale: string) =>
  ofLocale(DAY_WORDS, locale)
    ?.leads.split(", ")
    .map((lead) => lead.split(" ")) ?? [];

/** Whether the "and" at `at` belongs to a lead-in ("tot en met"). */
const inLead = (words: readonly string[], at: number, locale: string) =>
  leadsOf(locale).some((lead) =>
    lead.some((word, k) => k > 0 && word === wordOf(words[at]!) && saidAt(words, at - k, lead))
  );

/** Stands for the food in a reading of its amount alone. */
export const FOOD = "foodname";

/** The phrase's parts at its pauses, a pause inside a day ("December 24, 2027") none: a part goes
 * on the one before where together, up to the part's first "and", they read as a longer day. An
 * amount alone at the start goes on too ("two, eggs"), as does a day not whole yet ("until
 * December, 24"), but not in a phrase's `piece`: there it may be the food's before it. */
function pausedParts(
  phrase: string,
  locale: string,
  known: Calendar | null,
  units: UnitsMap,
  piece: boolean
) {
  const ands = andsOf(locale);

  return phrase.split(pausesOf(locale)).reduce<string[]>((parts, part) => {
    const last = parts.at(-1);
    const day = known && last ? dayOf(last, known) : null;
    const words = part.trim().split(/\s+/);
    const and = words.findIndex((word) => ands.includes(wordOf(word)));
    const head = (and < 0 ? words : words.slice(0, and)).join(" ");
    const longer = day && (day.date || !piece) && head ? dayOf(`${last} ${head}`, known!) : null;
    const amount =
      !piece &&
      parts.length === 1 &&
      !words.some((word) => spokenNumber(wordOf(word), locale) !== null)
        ? readSpokenPart(`${last} ${FOOD}`, locale, units)
        : null;

    if ((longer?.date && longer.rest === day!.rest) || (amount?.amount && amount.name === FOOD))
      parts[parts.length - 1] = `${last} ${part.trim()}`;
    else parts.push(part.trim());

    return parts;
  }, []);
}

/** The phrase in parts at its pauses and, unless a `piece`, at the language's "and", but not an "and"
 * after a bare number that ends no day or inside a lead-in; a trailing "and" makes no part. */
function partsOf(
  phrase: string,
  locale: string,
  known: Calendar | null,
  units: UnitsMap,
  piece: boolean
): string[] {
  const ands = andsOf(locale);

  return pausedParts(phrase, locale, known, units, piece)
    .flatMap((part) => {
      const words = withHalves(part, locale).split(/\s+/);
      const parts: string[][] = [[]];

      words.forEach((word, at) => {
        const before = parts.at(-1)!.at(-1);
        const number =
          before !== undefined &&
          spokenNumber(before, locale) !== null &&
          !(known && dayOf(parts.at(-1)!.join(" "), known)?.date);
        const splits = !piece && ands.includes(word.toLowerCase()) && !number;

        if (splits && !inLead(words, at, locale)) parts.push([]);
        else parts.at(-1)!.push(word);
      });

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

/** One food's words as the field reads them, its amount spoken or in digits. */
export const readSpokenPart = (part: string, locale: string, units: UnitsMap) =>
  readPart(withDigits(withHalves(part, locale), locale), locale, units);

/** Whether `words` from `at` on are said as `said`, word by word. */
const saidAt = (words: readonly string[], at: number, said: readonly string[]) =>
  at >= 0 &&
  said.every((word, k) => words[at + k] !== undefined && wordOf(words[at + k]!) === word);

/** A word's forms: as written, and its hyphenated words apart ("segunda feira"). */
const formsOf = (text: string) => {
  const words = wordOf(text).split(" ");
  const apart = words.flatMap((word) => word.split("-"));

  return apart.length > words.length ? [words, apart] : [words];
};

/** The days a part can name, in the language. */
export interface Calendar {
  today: Date;
  leads: string[][];
  fill: string[];
  /** Words before a weekday that make it another one. */
  other: string[];
  /** Days from today, as their words, longest first. */
  relative: Array<{ words: string[]; days: number }>;
  /** Each weekday's forms, Sunday first. */
  weekdays: string[][][];
  /** The forms speech shortens ("sexta"), a weekday only after a lead-in. */
  short: string[][];
  months: string[][];
  locale: string;
  units: UnitsMap;
}

export function calendarOf(locale: string, units: UnitsMap, now: Date): Calendar | null {
  const words = ofLocale(DAY_WORDS, locale);
  const today = addDays(now, 0);

  if (!words) return null;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const tail = ofLocale(WEEKDAY_TAIL, locale);
  const twoDays = ofLocale(DAY_AFTER_TOMORROW, locale);
  const days = [0, 1, 2].flatMap((days) =>
    formsOf(relative.format(days, "day")).map((forms) => ({ words: forms, days }))
  );

  if (twoDays) days.push({ words: twoDays.split(" "), days: 2 });
  const short: string[][] = [];

  return {
    today,
    leads: leadsOf(locale).sort((a, b) => b.length - a.length),
    fill: words.fill.split(" ").filter(Boolean),
    other: words.other?.split(" ") ?? [],
    relative: days.sort((a, b) => b.words.length - a.words.length),
    // 4 January 2026 is a Sunday.
    weekdays: Array.from({ length: 7 }, (_, day) => {
      const name = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
        new Date(Date.UTC(2026, 0, 4 + day))
      );
      const forms = formsOf(name);
      const cut = forms.at(-1)!.at(-1) === tail ? [forms.at(-1)!.slice(0, -1)] : [];

      short.push(...cut);

      return [...forms, ...cut].sort((a, b) => b.length - a.length);
    }),
    short,
    months: monthNames(locale),
    locale,
    units,
  };
}

/** What a day's words say: each part at most once, a date in digits the field reads alone. */
interface DaySaid {
  lead: boolean;
  parts: Map<"relative" | "weekday" | "day" | "month" | "year" | "typed", number | string>;
}

const DAY_NUMBER = /^(?:0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th|e|er|re|ème|ste|de|º|ª)?$/u;

/** The day said by the words from `at` to the end, or null where they aren't wholly one. */
function daySaidFrom(words: readonly string[], at: number, known: Calendar): DaySaid | null {
  const lead = known.leads.find((one) => saidAt(words, at, one));
  const said: DaySaid = { lead: lead !== undefined, parts: new Map() };
  let k = at + (lead?.length ?? 0);

  while (k < words.length) {
    const word = wordOf(words[k]!);
    const relative = known.relative.find((one) => saidAt(words, k, one.words));
    const weekday = known.weekdays
      .flatMap((forms, day) => forms.map((form) => ({ form, day })))
      .find(({ form }) => saidAt(words, k, form));
    const month = known.months.findIndex((forms) => forms.includes(word)) + 1;
    const typed =
      /^\d+\D\d+\D\d+$/.test(word) && readPantryText(word, known.locale, known.units).expiryDate;
    const [part, value, length] = relative
      ? (["relative", relative.days, relative.words.length] as const)
      : weekday
        ? (["weekday", weekday.day, weekday.form.length] as const)
        : month
          ? (["month", month, 1] as const)
          : /^\d{4}$/.test(word)
            ? (["year", Number(word), 1] as const)
            : DAY_NUMBER.test(word)
              ? (["day", Number.parseInt(word, 10), 1] as const)
              : typed
                ? (["typed", typed, 1] as const)
                : [null, null, 1];

    if (part === null && !known.fill.includes(word)) return null;
    if (weekday && !said.lead && known.short.includes(weekday.form)) return null;
    if (part !== null && said.parts.has(part)) return null;
    if (part !== null) said.parts.set(part, value);
    if (k + length === words.length && part === null) return null;
    k += length;
  }

  return said;
}

/** The date of what was said: the first day from today that fits every part of it, within the
 * coming year or the year said. Null where nothing fits or it isn't read for sure. */
function dateOf({ lead, parts }: DaySaid, known: Calendar): string | null {
  const [relative, weekday, day, month, year, typed] = (
    ["relative", "weekday", "day", "month", "year", "typed"] as const
  ).map((part) => parts.get(part));

  if (typed !== undefined) return parts.size === 1 ? String(typed) : null;
  if (relative !== undefined)
    return parts.size === 1 ? dateKey(addDays(known.today, Number(relative))) : null;
  // Without a lead-in only a weekday alone; a month needs its day, a year its month.
  if (parts.size === 0 || (!lead && (parts.size > 1 || weekday === undefined))) return null;
  if ((month !== undefined && day === undefined) || (year !== undefined && month === undefined))
    return null;
  const years = year === undefined ? 1 : 1 + Number(year) - known.today.getFullYear();
  // A weekday and its day number without a month mean one in the coming 31 days.
  const within = weekday !== undefined && day !== undefined && month === undefined ? 31 : 365;

  for (let k = 0; k <= 366 * years; k++) {
    const date = addDays(known.today, k);
    const on = [date.getDay(), date.getDate(), date.getMonth() + 1, date.getFullYear()];
    const fits = [weekday, day, month, year].every(
      (one, at) => one === undefined || one === on[at]
    );

    if (fits && (year !== undefined || k <= within)) return dateKey(date);
  }

  return null;
}

/** The date the words from `at` to the end say, null where they aren't wholly a day. */
export function dateSaid(words: readonly string[], at: number, known: Calendar) {
  const said = daySaidFrom(words, at, known);

  return said && dateOf(said, known);
}

/** Where a part's day starts, its words, its lead-in and its date (null where not read for sure): the
 * first lead-in whose words to the end are a day, else a lone weekday or relative day at the end
 * not after "next" nor another day word or a lead-in to no day ("tomorrow or Friday"). */
function dayOf(part: string, known: Calendar) {
  const words = part.split(/\s+/);
  let seen = false;

  for (let at = 0; at < words.length; at++) {
    const said = daySaidFrom(words, at, known);
    const date = said && dateOf(said, known);
    const lead = said?.lead ?? false;
    const day = {
      rest: words.slice(0, at).join(" "),
      words: words.slice(at).join(" "),
      lead,
      date,
    };

    if (lead) return day;
    if (date && at > 0 && !seen && !known.other.includes(wordOf(words[at - 1]!))) return day;
    seen ||= [
      ...known.leads,
      ...known.relative.map((one) => one.words),
      ...known.weekdays.flat(),
    ].some((said) => saidAt(words, at, said));
  }

  return null;
}

type SpokenRow = ReturnType<typeof readPart>;

/** The rows a phrase's parts gave, and its words, each with the place of the row read from it or null.
 * A part's words go up to the next part's first; an "and" goes with the part before it. */
function phraseRead(
  said: readonly string[],
  parts: readonly string[],
  rowOf: ReadonlyArray<SpokenRow | null>
) {
  const rows = [...new Set(rowOf)].flatMap((row) => (row?.name.trim() ? [row] : []));
  let from = 0;
  const starts = parts.map((part) => {
    const words = part.split(/\s+/);
    const at = said.findIndex((word, k) => k >= from && wordOf(word) === wordOf(words[0]!));
    // "One and a half" is written 1.5 by now: such a part begins where the last one ends.
    const start = at < 0 ? from : at;

    from = start + words.length;

    return start;
  });
  const words = said.map((word, k) => {
    const mine = rowOf[starts.filter((start) => start <= k).length - 1];
    const row = rows.findIndex((one) => one === mine);

    return { word, row: row < 0 ? null : row };
  });

  return { rows, words };
}

/** A spoken phrase as foods, each part read as the Pantry's field reads a typed text, the day at its
 * end its date; a part that is only a day dates the one before. A `piece` isn't split at "and". */
export function readSpokenPhrase(
  phrase: string,
  locale: string,
  units: UnitsMap,
  {
    now = new Date(),
    known = calendarOf(locale, units, now),
    piece = false,
  }: { now?: Date; known?: Calendar | null; piece?: boolean } = {}
) {
  const text = asSpoken(phrase);
  const parts = partsOf(text, locale, known, units, piece);
  const rowOf: SpokenRow[] = [];

  for (const part of parts) {
    const day = known && dayOf(part, known);
    const before = rowOf.at(-1);
    const reading = day && readPart(withDigits(day.rest, locale), locale, units);

    if (day?.date && day.rest === "" && before?.expiryDate === null) {
      before.expiryDate = day.date;
      rowOf.push(before);
    } else if (!reading || reading.expiryDate !== null || (day.date && reading.name.trim() === ""))
      rowOf.push(readPart(withDigits(part, locale), locale, units));
    else if (day.date) rowOf.push({ ...reading, expiryDate: day.date });
    else rowOf.push({ ...reading, name: [reading.name, day.words].join(" ").trim() });
  }

  return phraseRead(text.split(/\s+/).filter(Boolean), parts, rowOf);
}

/** Whether `part` holds a number besides the amount its reading took off the start or the end, which
 * may be another food's ("two eggs 500 grams flour"), or `name` isn't the rest of it as said. */
function numberInside(part: string, name: string, locale: string, units: UnitsMap): boolean {
  const words = part.split(/\s+/);
  const left = name.split(/\s+/).length;
  const start = words.length - left;
  const atStart = words.slice(start).join(" ") === name;
  const [from, to] = atStart ? [0, start] : [left, words.length];
  const numbers = words.flatMap((word, at) => {
    const alone = readSpokenPart(`${wordOf(word)} ${FOOD}`, locale, units);

    return alone.amount !== null && alone.name === FOOD ? [at] : [];
  });

  return (
    (!atStart && words.slice(0, left).join(" ") !== name) ||
    numbers.some((at, k) => at !== from + k || at >= to)
  );
}

/** The run of `words` that `rest` lacks. */
function wordsOff(words: readonly string[], rest: readonly string[]) {
  const from = words.findIndex((word, at) => word !== rest[at]);

  return from < 0 ? [] : words.slice(from, from + words.length - rest.length);
}

/** A spoken phrase as groceries, which hold no dates: `withoutRepeat` takes a repeat off a part, and a
 * day goes with its lead-in ("until Friday") or stays ("for Friday"). Words taken off have no row. */
export function readSpokenGroceries(
  phrase: string,
  locale: string,
  units: UnitsMap,
  withoutRepeat: (part: string) => string,
  now = new Date()
) {
  const known = calendarOf(locale, units, now);
  const text = asSpoken(phrase);
  const said = text.split(/\s+/).filter(Boolean);
  const parts = partsOf(text, locale, known, units, false);
  const unused = new Set<number>();
  let from = 0;

  const rowOf = parts.map((part): SpokenRow | null => {
    const kept = withoutRepeat(part);
    const day = known && dayOf(kept, known);
    const rest = day?.date && day.lead ? day.rest : kept;
    const starts = from;

    for (const [whole, left] of [
      [part, kept],
      [kept, rest],
    ] as const) {
      const off = wordsOff(whole.split(/\s+/), left.split(/\s+/).filter(Boolean)).map(wordOf);
      const at = off.length ? said.findIndex((_, k) => k >= starts && saidAt(said, k, off)) : -1;

      if (at < 0) continue;
      off.forEach((_, k) => unused.add(at + k));
      from = Math.max(from, at + off.length);
    }
    if (rest === "") return null;
    const row = readPart(withDigits(rest, locale), locale, units);
    // A date in digits without a lead-in was read off the end.
    const name = row.expiryDate ? `${row.name} ${rest.split(/\s+/).at(-1)}` : row.name;

    if (row.amount !== null && numberInside(rest, name, locale, units))
      return { name: rest, amount: null, unit: null, expiryDate: null };

    return { ...row, name, expiryDate: null };
  });
  const { rows, words } = phraseRead(said, parts, rowOf);

  return { rows, words: words.map((word, at) => (unused.has(at) ? { ...word, row: null } : word)) };
}
