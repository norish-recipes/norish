import type { UnitsMap } from "@norish/config/zod/server-config";

import { readPantryText } from "./pantry-text";

/** The words for "and" between two foods, by language: shipped data, not a setting. */
const AND_WORDS: Readonly<Record<string, readonly string[]>> = {
  en: ["and"],
  nl: ["en"],
  de: ["und"],
  fr: ["et"],
  es: ["y", "e"],
  it: ["e", "ed"],
  pt: ["e"],
  da: ["og"],
  no: ["og"],
  sv: ["och"],
  fi: ["ja"],
  pl: ["i", "oraz"],
  cs: ["a"],
  ru: ["и"],
  uk: ["і", "та", "й"],
  bg: ["и"],
  ko: ["그리고"],
  ar: ["و"],
};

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

/** Commas, semicolons and sentence ends; a decimal comma or point has no space after it. */
const PAUSES = /[,;.](?=\s|$)|[،、。]/u;

const languageOf = (locale: string) => locale.split("-")[0]!.toLowerCase();

/** The phrase in parts at its pauses and at the language's "and"; a trailing "and" makes no part. */
function partsOf(phrase: string, language: string): string[] {
  const ands = AND_WORDS[language] ?? [];

  return phrase
    .split(PAUSES)
    .flatMap((part) => {
      const words = part.trim().split(/\s+/);
      const parts: string[][] = [[]];

      for (const word of words)
        if (ands.includes(word.toLocaleLowerCase(language))) parts.push([]);
        else parts.at(-1)!.push(word);

      return parts.map((each) => each.join(" "));
    })
    .filter((part) => part !== "");
}

/** A spoken number at the front as its digits, so the field's reading takes it as the amount. */
function withDigits(part: string, language: string): string {
  const [first = "", ...rest] = part.split(" ");
  const word = first.toLocaleLowerCase(language);
  const numbers = NUMBER_WORDS[language]?.split(", ") ?? [];
  const at = numbers.findIndex((forms) => forms.split(" ").includes(word));

  return at < 0 || rest.length === 0 ? part : [String(at + 1), ...rest].join(" ");
}

/** A spoken phrase as foods: each part read as the Pantry's field reads a typed text. */
export function readSpokenPhrase(phrase: string, locale: string, units: UnitsMap) {
  const language = languageOf(locale);

  return partsOf(phrase, language)
    .map((part) => readPantryText(withDigits(part, language), locale, units))
    .filter(({ name }) => name.trim() !== "");
}
