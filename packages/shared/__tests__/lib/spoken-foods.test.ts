import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";
import { withoutHesitations } from "@norish/shared/lib/spoken-pantry";

import { rowsOf } from "../helpers/spoken-rows";

const units = defaultUnits as UnitsMap;
// Wednesday 16 December 2026.
const now = new Date(2026, 11, 16, 12);

/** The phrase read as it is heard: without its hesitations. */
const check = (names: string[], said: string, locale: string) =>
  checkSpokenFoods(names, withoutHesitations(said, locale), locale, units, now);

describe("checkSpokenFoods", () => {
  const spec = "two litres of milk best before Friday, a loaf of bread and six eggs";
  const nlSpec = "twee liter melk tot vrijdag, een brood en zes eieren";

  it.each<[string, string, string[], string[]]>([
    // The spec's phrase, the loaf of bread as bread.
    [
      "en",
      spec,
      ["milk", "bread", "eggs"],
      ["milk | 2 | liter | 2026-12-18", "bread | 1 | - | -", "eggs | 6 | - | -"],
    ],
    [
      "nl",
      nlSpec,
      ["melk", "brood", "eieren"],
      ["melk | 2 | liter | 2026-12-18", "brood | 1 | - | -", "eieren | 6 | - | -"],
    ],
    // Foods told apart without "and" or commas.
    [
      "en",
      "milk bread and six eggs",
      ["milk", "bread", "eggs"],
      ["milk | - | - | -", "bread | - | - | -", "eggs | 6 | - | -"],
    ],
    [
      "nl",
      "melk brood eieren",
      ["melk", "brood", "eieren"],
      ["melk | - | - | -", "brood | - | - | -", "eieren | - | - | -"],
    ],
    [
      "en",
      "milk until Friday bread",
      ["milk", "bread"],
      ["milk | - | - | 2026-12-18", "bread | - | - | -"],
    ],
    [
      "en",
      "milk best before friday two eggs",
      ["milk", "eggs"],
      ["milk | - | - | 2026-12-18", "eggs | 2 | - | -"],
    ],
    [
      "nl",
      "melk tot morgen en kaas tot vrijdag",
      ["melk", "kaas"],
      ["melk | - | - | 2026-12-17", "kaas | - | - | 2026-12-18"],
    ],
    // A1: every word the model left out of a name ends in null.
    ["en", "chicken breast", ["chicken"], ["chicken | - | - | -"]],
    ["en", "chicken breast", ["chicken breast"], ["chicken breast | - | - | -"]],
    ["en", "two litres of semi skimmed milk", ["milk"], ["milk | - | - | -"]],
    [
      "en",
      "two litres of semi skimmed milk",
      ["semi skimmed milk"],
      ["semi skimmed milk | 2 | liter | -"],
    ],
    [
      "en",
      "milk and bread until Friday",
      ["milk", "bread"],
      ["milk | - | - | -", "bread | - | - | 2026-12-18"],
    ],
    ["en", "milk and bread until Friday", ["milk"], ["milk | - | - | -"]],
    ["en", "milk two litres", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until next Friday", ["milk"], ["milk | - | - | -"]],
    ["pt-BR", "leite até sexta", ["leite"], ["leite | - | - | 2026-12-18"]],
    // Amount, unit and day as the plain reading takes them (R2 to R6, G1, G3).
    ["en", "a dozen eggs", ["eggs"], ["eggs | 1 | dozen | -"]],
    ["en", "500g flour", ["flour"], ["flour | 500 | gram | -"]],
    ["en", "milk 2 litres until Friday", ["milk"], ["milk | 2 | liter | 2026-12-18"]],
    ["en", "milk until the 24th", ["milk"], ["milk | - | - | 2026-12-24"]],
    ["en", "yoghurt until the 24th of December", ["yoghurt"], ["yoghurt | - | - | 2026-12-24"]],
    ["en", "butter best before tomorrow", ["butter"], ["butter | - | - | 2026-12-17"]],
    ["nl", "kaas tot 23 december", ["kaas"], ["kaas | - | - | 2026-12-23"]],
    ["nl", "melk tot 24 december 2027", ["melk"], ["melk | - | - | 2027-12-24"]],
    ["nl", "anderhalve liter melk tot morgen", ["melk"], ["melk | 1.5 | liter | 2026-12-17"]],
    ["de-formal", "Milch bis 18. Dezember", ["Milch"], ["Milch | - | - | 2026-12-18"]],
    [
      "de-formal",
      "zwei Liter Milch und 500 Gramm Mehl",
      ["Milch", "Mehl"],
      ["Milch | 2 | liter | -", "Mehl | 500 | gram | -"],
    ],
    ["fr", "deux litres de lait jusqu'à vendredi", ["lait"], ["lait | 2 | liter | 2026-12-18"]],
    [
      "nl",
      "een pak rijst en vier tomaten",
      ["rijst", "tomaten"],
      ["rijst | 1 | pack | -", "tomaten | 4 | - | -"],
    ],
    ["nl", "twee peren", ["peren"], ["peren | 2 | - | -"]],
    ["en", "two 500g bags of flour", ["flour"], ["flour | - | - | -"]],
    ["en", "milk, 2 litres", ["milk"], ["milk | - | - | -"]],
    ["en", "milk 18 litres December 18", ["milk"], ["milk | - | - | -"]],
    // R1: names by place, an "and" inside one, also across a pause.
    ["en", "macaroni and cheese", ["macaroni and cheese"], ["macaroni and cheese | - | - | -"]],
    [
      "en",
      "green apples and green beans",
      ["green apples", "green beans"],
      ["green apples | - | - | -", "green beans | - | - | -"],
    ],
    ["en", "green apples and green beans", ["green apples"], ["green apples | - | - | -"]],
    ["de-formal", "Milch, Brot", ["Milch Brot"], ["Milch Brot | - | - | -"]],
    [
      "nl",
      "macaroni met kaas en twee uien",
      ["macaroni met kaas", "uien"],
      ["macaroni met kaas | - | - | -", "uien | 2 | - | -"],
    ],
    [
      "nl",
      "macaroni met kaas en twee uien",
      ["macaroni met kaas en twee uien"],
      ["macaroni met kaas en twee uien | - | - | -"],
    ],
    // Foods lost, doubled, joined, out of order or not said.
    ["en", "milk and bread", ["milk bread"], []],
    ["en", "milk and bread", ["milk", "milk", "bread"], ["milk | - | - | -", "bread | - | - | -"]],
    ["nl", "melk en brood", ["brood", "melk"], ["melk | - | - | -", "brood | - | - | -"]],
    ["en", "milk and bread", ["milk", "butter"], ["milk | - | - | -"]],
    ["en", "milk and some stuff", ["milk"], ["milk | - | - | -"]],
    [
      "en",
      "milk and a loaf of bread",
      ["milk and a loaf of bread"],
      ["milk and a loaf of bread | - | - | -"],
    ],
    ["en", "fish and chips", ["fish and chips"], ["fish and chips | - | - | -"]],
    ["en", "milk", [], []],
    ["en", "milk", ["  "], []],
    // P2 to P4: days and amounts bound to the wrong food.
    ["en", "best before Friday, milk", ["milk"], ["milk | - | - | -"]],
    ["de-formal", "bis Freitag die Milch", ["Milch"], ["Milch | - | - | -"]],
    [
      "en",
      "milk until Friday then two eggs",
      ["milk", "eggs"],
      ["milk | - | - | -", "eggs | 2 | - | -"],
    ],
    ["en", "milk until Friday then two eggs", ["milk"], ["milk | - | - | -"]],
    ["en", "eggs six and milk", ["eggs", "milk"], ["eggs | - | - | -", "milk | - | - | -"]],
    ["en", "2% milk", ["milk"], ["milk | - | - | -"]],
    // Q3 to Q8: days it can't read, and names with an amount or a day in them, which stay as said.
    ["en", "milk until 18.12.2026", ["milk"], ["milk | - | - | -"]],
    ["de-formal", "Milch bis 18.12.", ["Milch"], ["Milch | - | - | -"]],
    ["en", "milk 2026-12-18 and eggs", ["milk", "eggs"], ["milk | - | - | -", "eggs | - | - | -"]],
    ["en", "milk until the twenty fifth of December", ["milk"], ["milk | - | - | -"]],
    ["en", "two eggs", ["two eggs"], ["two eggs | - | - | -"]],
    ["en", "a loaf of bread", ["a loaf of bread"], ["a loaf of bread | - | - | -"]],
    ["en", "milk until Friday", ["milk until Friday"], ["milk until Friday | - | - | -"]],
    ["en", "Friday pizza", ["Friday pizza"], ["Friday pizza | - | - | -"]],
    ["en", "Friday pizza", ["pizza"], ["pizza | - | - | -"]],
    ["en", "sun-dried tomatoes", ["sun-dried tomatoes"], ["sun-dried tomatoes | - | - | -"]],
    ["pt-BR", "leite até sexta-feira", ["leite"], ["leite | - | - | 2026-12-18"]],
    ["pt-BR", "leite até segunda feira", ["leite"], ["leite | - | - | 2026-12-21"]],
    ["en", "2 % milk", ["2 % milk"], ["2% milk | - | - | -"]],
    ["en", "2 % milk", ["2% milk"], ["2% milk | - | - | -"]],
    // C1: a part that is only a lead-in and a day dates the food before it.
    ["en", "Milk, best before Friday", ["milk"], ["Milk | - | - | 2026-12-18"]],
    ["nl", "melk, houdbaar tot vrijdag", ["melk"], ["melk | - | - | 2026-12-18"]],
    [
      "en",
      "milk and eggs, best before Friday",
      ["milk", "eggs"],
      ["milk | - | - | -", "eggs | - | - | 2026-12-18"],
    ],
    [
      "en",
      "milk, until Friday bread",
      ["milk", "bread"],
      ["milk | - | - | 2026-12-18", "bread | - | - | -"],
    ],
    ["en", "milk until Friday, best before Saturday", ["milk"], ["milk | - | - | -"]],
    ["en", "milk, Friday or so", ["milk"], ["milk | - | - | -"]],
    // Z1: words after a name that are neither amount nor day.
    [
      "pt-BR",
      "leite até sexta e pão",
      ["leite", "pão"],
      ["leite | - | - | 2026-12-18", "pão | - | - | -"],
    ],
    [
      "nl",
      "drie peren en een zak aardappelen tot volgende week maandag",
      ["peren", "aardappelen"],
      ["peren | 3 | - | -", "aardappelen | 1 | bag | -"],
    ],
    // The longest day said after a name, a container only where it is one, a comma in a date.
    [
      "en",
      "milk until December 24 2027 eggs",
      ["milk", "eggs"],
      ["milk | - | - | 2027-12-24", "eggs | - | - | -"],
    ],
    [
      "nl",
      "melk tot 24 december brood",
      ["melk", "brood"],
      ["melk | - | - | 2026-12-24", "brood | - | - | -"],
    ],
    [
      "de-formal",
      "Milch bis zum 24. Dezember 2027 Eier",
      ["Milch", "Eier"],
      ["Milch | - | - | 2027-12-24", "Eier | - | - | -"],
    ],
    ["en", "cream of tartar", ["tartar"], ["tartar | - | - | -"]],
    ["en", "a tin of tomatoes", ["tomatoes"], ["tomatoes | 1 | can | -"]],
    ["nl", "sap van sinaasappels", ["sinaasappels"], ["sinaasappels | - | - | -"]],
    ["es", "leche de coco", ["coco"], ["coco | - | - | -"]],
    ["es", "un cartón de leche", ["leche"], ["leche | 1 | - | -"]],
    ["fr", "jus de pomme", ["pomme"], ["pomme | - | - | -"]],
    [
      "en",
      "milk until December 24, 2027, eggs",
      ["milk", "eggs"],
      ["milk | - | - | 2027-12-24", "eggs | - | - | -"],
    ],
    [
      "nl",
      "melk tot 24 december 2027, eieren",
      ["melk", "eieren"],
      ["melk | - | - | 2027-12-24", "eieren | - | - | -"],
    ],
    ["en", "bread next Monday", ["bread"], ["bread | - | - | -"]],
    ["pt-BR", "carne de segunda", ["carne"], ["carne | - | - | -"]],
    // Extra words around the foods are left over.
    [
      "en",
      "milk bread eggs cheese and two onions",
      ["milk", "bread", "eggs", "cheese", "onions"],
      [
        "milk | - | - | -",
        "bread | - | - | -",
        "eggs | - | - | -",
        "cheese | - | - | -",
        "onions | 2 | - | -",
      ],
    ],
    [
      "nl",
      "ik heb nog wat melk en ook twee broden",
      ["melk", "broden"],
      ["melk | - | - | -", "broden | 2 | - | -"],
    ],
    [
      "en",
      "uh milk um and then bread and also eggs",
      ["milk", "bread", "eggs"],
      ["milk | - | - | -", "bread | - | - | -", "eggs | - | - | -"],
    ],
    [
      "en",
      "a loaf of bread, a tin of beans.",
      ["bread", "beans"],
      ["bread | 1 | - | -", "beans | 1 | can | -"],
    ],
    ["en", "two eggs please", ["eggs"], ["eggs | 2 | - | -"]],
    // An amount or a date read from half its words is none.
    ["en", "milk until Friday next week", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until Friday the twenty fourth", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until Friday, the 24th", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until Friday, no, Saturday", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until December 24 or 25", ["milk"], ["milk | - | - | -"]],
    ["nl", "melk tot vrijdag over een week", ["melk"], ["melk | - | - | -"]],
    ["en", "half a dozen eggs", ["eggs"], ["eggs | - | - | -"]],
    ["en", "half a litre of milk", ["milk"], ["milk | - | - | -"]],
    ["en", "twenty four eggs", ["eggs"], ["eggs | - | - | -"]],
    ["en", "a hundred and two eggs", ["eggs"], ["eggs | - | - | -"]],
    ["en", "two or three onions", ["onions"], ["onions | - | - | -"]],
    ["en", "two to three onions", ["onions"], ["onions | - | - | -"]],
    ["en", "two, three onions", ["onions"], ["onions | - | - | -"]],
    ["en", "three quarters of a litre of milk", ["milk"], ["milk | - | - | -"]],
    ["en", "milk 2 January", ["milk"], ["milk | - | - | -"]],
    ["en", "two eggs, no wait, three", ["eggs"], ["eggs | - | - | -"]],
    ["nl", "twee of drie uien", ["uien"], ["uien | - | - | -"]],
    ["nl", "vijftien 500g zakken bloem", ["bloem"], ["bloem | - | - | -"]],
    ["fr", "vingt et un oeufs", ["oeufs"], ["oeufs | - | - | -"]],
    ["fr", "vingt-quatre 500g paquets de farine", ["farine"], ["farine | - | - | -"]],
    ["es", "treinta y dos huevos", ["huevos"], ["huevos | - | - | -"]],
    ["it", "venti due uova", ["uova"], ["uova | - | - | -"]],
    ["pt-BR", "vinte e dois ovos", ["ovos"], ["ovos | - | - | -"]],
    ["de-formal", "zwei bis drei Eier", ["Eier"], ["Eier | - | - | -"]],
    ["sv", "hundra två ägg", ["ägg"], ["ägg | - | - | -"]],
    ["pl", "dwadzieścia dwa jajka", ["jajka"], ["jajka | - | - | -"]],
    ["cs", "dvacet dva vejce", ["vejce"], ["vejce | - | - | -"]],
    ["ru", "двадцать два яйца", ["яйца"], ["яйца | - | - | -"]],
    ["uk", "двадцять два яйця", ["яйця"], ["яйця | - | - | -"]],
    ["bg", "двадесет и два домата", ["домата"], ["домата | - | - | -"]],
    // Filler, a name after them and the words between keep them.
    [
      "en",
      "also two eggs and then a dozen rolls",
      ["eggs", "rolls"],
      ["eggs | 2 | - | -", "rolls | 1 | dozen | -"],
    ],
    [
      "en",
      "milk until Friday and also eggs until Saturday",
      ["milk", "eggs"],
      ["milk | - | - | 2026-12-18", "eggs | - | - | 2026-12-19"],
    ],
    ["en", "one and a half litres of milk", ["milk"], ["milk | 1.5 | liter | -"]],
    ["fr", "un kilo et demi de farine", ["farine"], ["farine | 1.5 | kilogram | -"]],
    ["en", "two dozen eggs", ["eggs"], ["eggs | 2 | dozen | -"]],
    [
      "en",
      "milk until December 24, 2 eggs",
      ["milk", "eggs"],
      ["milk | - | - | 2026-12-24", "eggs | 2 | - | -"],
    ],
    // Overlapping names, in either order.
    [
      "en",
      "coconut milk and milk",
      ["milk", "coconut milk"],
      ["coconut milk | - | - | -", "milk | - | - | -"],
    ],
    [
      "en",
      "coconut milk and milk",
      ["coconut milk", "milk"],
      ["coconut milk | - | - | -", "milk | - | - | -"],
    ],
    [
      "en",
      "egg noodles and eggs",
      ["eggs", "egg noodles"],
      ["egg noodles | - | - | -", "eggs | - | - | -"],
    ],
    [
      "en",
      "egg noodles and eggs",
      ["egg noodles", "eggs"],
      ["egg noodles | - | - | -", "eggs | - | - | -"],
    ],
    [
      "en",
      "two cartons of coconut milk and a litre of milk",
      ["milk", "coconut milk"],
      ["coconut milk | 2 | cartons | -", "milk | 1 | liter | -"],
    ],
    // A name spelled with other punctuation, never another word form.
    [
      "en",
      "two litres of semi skimmed milk and bread",
      ["semi-skimmed milk", "bread"],
      ["semi skimmed milk | 2 | liter | -", "bread | - | - | -"],
    ],
    ["en", "two chick-peas", ["chickpeas"], ["chick-peas | 2 | - | -"]],
    ["de-formal", "anderthalb Liter Milch", ["Milch"], ["Milch | 1.5 | liter | -"]],
    ["en", "semi-skimmed milk", ["semi skimmed milk"], ["semi-skimmed milk | - | - | -"]],
    ["nl", "twee broden en melk", ["brood", "melk"], ["melk | - | - | -"]],
    // The same food said again after a correction replaces the first.
    ["en", "two eggs, no wait, three eggs", ["eggs"], ["eggs | 3 | - | -"]],
    ["en", "two eggs no three eggs", ["eggs"], ["eggs | 3 | - | -"]],
    ["en", "two, no wait, three eggs", ["eggs"], ["eggs | - | - | -"]],
    ["nl", "twee eieren, nee wacht, drie eieren", ["eieren"], ["eieren | 3 | - | -"]],
    ["de-formal", "zwei Eier, nein warte, drei Eier", ["Eier"], ["Eier | 3 | - | -"]],
    ["fr", "deux oeufs, non attends, trois oeufs", ["oeufs"], ["oeufs | 3 | - | -"]],
    ["es", "dos huevos, no espera, tres huevos", ["huevos"], ["huevos | 3 | - | -"]],
    ["it", "due uova, no aspetta, tre uova", ["uova"], ["uova | 3 | - | -"]],
    ["pt-BR", "dois ovos, não espera, três ovos", ["ovos"], ["ovos | 3 | - | -"]],
    ["da", "to æg, nej vent, tre æg", ["æg"], ["æg | 3 | - | -"]],
    ["no", "to egg, nei vent, tre egg", ["egg"], ["egg | 3 | - | -"]],
    ["sv", "två ägg, nej vänta, tre ägg", ["ägg"], ["ägg | 3 | - | -"]],
    ["fi", "kaksi munaa, ei kun, kolme munaa", ["munaa"], ["munaa | 3 | - | -"]],
    ["pl", "dwa jajka, nie czekaj, trzy jajka", ["jajka"], ["jajka | 3 | - | -"]],
    ["cs", "dva vejce, ne počkej, tři vejce", ["vejce"], ["vejce | 3 | - | -"]],
    ["hu", "két tojás, nem várj, három tojás", ["tojás"], ["tojás | 3 | - | -"]],
    ["ru", "два яйца, нет подожди, три яйца", ["яйца"], ["яйца | 3 | - | -"]],
    ["uk", "два яйця, ні зачекай, три яйця", ["яйця"], ["яйця | 3 | - | -"]],
    ["bg", "два домата, не чакай, три домата", ["домата"], ["домата | 3 | - | -"]],
    ["en", "two eggs, no wait, three eggs", ["eggs", "eggs"], ["eggs | 3 | - | -"]],
    ["en", "two eggs, no wait, I have three eggs", ["eggs"], ["eggs | 3 | - | -"]],
    ["en", "one egg, no wait, two eggs, three eggs", ["eggs"], ["eggs | - | - | -"]],
    [
      "en",
      "two eggs, no wait, egg noodles",
      ["eggs", "egg noodles"],
      ["eggs | 2 | - | -", "egg noodles | - | - | -"],
    ],
    ["en", "two eggs, no milk, three eggs", ["eggs"], ["eggs | - | - | -"]],
    // A hesitation between commas.
    ["en", "two, uh, eggs", ["eggs"], ["eggs | 2 | - | -"]],
    ["en", "milk until, uh, Friday", ["milk"], ["milk | - | - | 2026-12-18"]],
    ["en", "coconut, um, milk", ["coconut milk"], ["coconut milk | - | - | -"]],
    [
      "en",
      "milk 2 litres, uh, eggs",
      ["milk", "eggs"],
      ["milk | 2 | liter | -", "eggs | - | - | -"],
    ],
    [
      "en",
      "milk 2 litres uh, eggs",
      ["milk", "eggs"],
      ["milk | 2 | liter | -", "eggs | - | - | -"],
    ],
    ["en", "milk, 2 litres, eggs", ["milk", "eggs"], ["milk | - | - | -", "eggs | - | - | -"]],
    // Only a name's exact words are its place, never a number, an article or a lead-in.
    ["de", "ein Brot und zwei Eier", ["Brot", "Eier"], ["Brot | 1 | - | -", "Eier | 2 | - | -"]],
    [
      "de",
      "ein Liter Milch und sechs Eier",
      ["Milch", "Eier"],
      ["Milch | 1 | liter | -", "Eier | 6 | - | -"],
    ],
    ["de", "ein Dutzend Eier", ["Eier"], ["Eier | 1 | dozen | -"]],
    [
      "de",
      "Milch bis Freitag und zwei Bier",
      ["Milch", "Bier"],
      ["Milch | - | - | 2026-12-18", "Bier | 2 | - | -"],
    ],
    ["en", "two eggs", ["two", "eggs"], ["eggs | 2 | - | -"]],
    ["de", "Milch bis Freitag", ["Milch", "bis"], ["Milch | - | - | 2026-12-18"]],
    ["fr", "deux douzaines d'oeufs", ["oeufs"], ["d'oeufs | 2 | dozen | -"]],
    // A name in its other number stands for the words said, but for no word known as another.
    ["en", "two eggs and milk", ["egg", "milk"], ["eggs | 2 | - | -", "milk | - | - | -"]],
    ["en", "two eggs, no wait, three eggs", ["egg"], ["eggs | 3 | - | -"]],
    [
      "en",
      "two red onions and an onion",
      ["red onion", "onion"],
      ["red onions | 2 | - | -", "onion | 1 | - | -"],
    ],
    ["nl", "twaalf melk en brood", ["melken", "brood"], ["melk | 12 | - | -", "brood | - | - | -"]],
    ["en", "a pint of half-and-half", ["half and half"], ["half-and-half | 1 | pint | -"]],
    ["en", "two chick peas", ["chickpeas"], ["chick peas | 2 | - | -"]],
    ["de", "ein Brot", ["Brot", "Eier"], ["Brot | 1 | - | -"]],
    ["de", "Milch bis Freitag", ["Milch", "Bier"], ["Milch | - | - | 2026-12-18"]],
    // A number left over before or after the food cancels its amount.
    ["en", "one point five litres of milk", ["milk"], ["milk | - | - | -"]],
    ["nl", "twee komma vijf liter melk", ["melk"], ["melk | - | - | -"]],
    ["de", "zwei Komma fünf Liter Milch", ["Milch"], ["Milch | - | - | -"]],
    ["fr", "deux virgule cinq litres de lait", ["lait"], ["lait | - | - | -"]],
    ["es", "dos coma cinco litros de leche", ["leche"], ["leche | - | - | -"]],
    ["nl", "twee à drie uien", ["uien"], ["uien | - | - | -"]],
    ["nl", "een stuk of drie uien", ["uien"], ["uien | - | - | -"]],
    ["en", "two maybe three onions", ["onions"], ["onions | - | - | -"]],
    ["fr", "deux ou peut-être trois oignons", ["oignons"], ["oignons | - | - | -"]],
    ["en", "four times two eggs", ["eggs"], ["eggs | - | - | -"]],
    ["en", "2 or 3 onions", ["onions"], ["onions | - | - | -"]],
    ["en", "onions 2 or 3", ["onions"], ["onions | - | - | -"]],
    ["fr", "vingt-et-un oeufs", ["oeufs"], ["oeufs | - | - | -"]],
    ["en", "bread 2 3 eggs", ["bread", "eggs"], ["bread | - | - | -", "eggs | - | - | -"]],
    ["en", "milk 1 1/2 litres", ["milk"], ["milk | 1.5 | liter | -"]],
    ["en", "two eggs or three", ["eggs"], ["eggs | - | - | -"]],
    ["en", "two eggs, no wait, make that three", ["eggs"], ["eggs | - | - | -"]],
    ["nl", "twee eieren, nee, doe maar drie", ["eieren"], ["eieren | - | - | -"]],
    ["en", "cheese 48 plus", ["cheese"], ["cheese | - | - | -"]],
    ["nl", "kaas 48 plus", ["kaas"], ["kaas | - | - | -"]],
    [
      "en",
      "two or three onions and four eggs",
      ["onions", "eggs"],
      ["onions | - | - | -", "eggs | 4 | - | -"],
    ],
    ["it", "diciamo tre uova", ["uova"], ["uova | 3 | - | -"]],
    ["it", "ventitré uova", ["uova"], ["uova | - | - | -"]],
    // A day or number left over cancels its date.
    ["en", "milk until Friday, or Saturday", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until Friday, maybe Saturday", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until Friday, not Saturday", ["milk"], ["milk | - | - | -"]],
    ["en", "milk until Friday, make that Saturday", ["milk"], ["milk | - | - | -"]],
    ["nl", "melk tot vrijdag, of zaterdag", ["melk"], ["melk | - | - | -"]],
    ["en", "milk until December 24 and 25", ["milk"], ["milk | - | - | -"]],
    ["fr", "lait jusqu'à vendredi, la semaine prochaine", ["lait"], ["lait | - | - | -"]],
    [
      "en",
      "milk until Friday bag of rice",
      ["milk", "rice"],
      ["milk | - | - | 2026-12-18", "rice | - | - | -"],
    ],
    // A name's own words are no unit, amount or evidence.
    ["en", "two cup noodles", ["cup noodles"], ["cup noodles | 2 | - | -"]],
    ["en", "two glass noodles", ["glass noodles"], ["glass noodles | 2 | - | -"]],
    ["en", "two can openers", ["can openers"], ["can openers | 2 | - | -"]],
    ["nl", "twee blad spinazie", ["blad spinazie"], ["blad spinazie | 2 | - | -"]],
    ["en", "seven up", ["seven up"], ["seven up | - | - | -"]],
    ["en", "a pint of half and half", ["half and half"], ["half and half | 1 | pint | -"]],
    // A unit of more than one word.
    ["en", "10 fl oz of cream", ["cream"], ["cream | 10 | fluid_ounce | -"]],
    // A correction: the model names the food meant, the other words stay.
    ["en", "milk no wait oat milk", ["oat milk"], ["oat milk | - | - | -"]],
    ["nl", "boter, nee wacht, twee pakjes margarine", ["margarine"], ["margarine | 2 | pack | -"]],
  ])("%s: %s, %j", (locale, said, names, rows) => {
    expect(rowsOf(check(names, said, locale).rows)).toEqual(rows);
  });

  it.each<[string, string, string[], string]>([
    ["en", "uh milk um and then bread", ["milk", "bread"], "milk* and then bread*"],
    ["nl", "twee broden en melk", ["brood", "melk"], "twee broden en melk*"],
    [
      "en",
      "half a dozen eggs until Friday next week",
      ["eggs"],
      "half a dozen eggs* until Friday next week",
    ],
    ["en", "two eggs, no wait, three eggs", ["eggs"], "two eggs, no wait, three* eggs*"],
    [
      "nl",
      "ik heb nog, eh, twee liter melk tot vrijdag hoor",
      ["melk"],
      "ik heb nog, twee* liter* melk* tot vrijdag hoor",
    ],
  ])("%s: marks the words of %s that became a food", (locale, said, names, marked) => {
    const { words } = check(names, said, locale);

    expect(words.map(({ word, used }) => (used ? `${word}*` : word)).join(" ")).toBe(marked);
  });
});
