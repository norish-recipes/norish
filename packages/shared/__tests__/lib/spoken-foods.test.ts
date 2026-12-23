import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";

const units = defaultUnits as UnitsMap;
// Wednesday 16 December 2026.
const now = new Date(2026, 11, 16, 12);

const rowsOf = (rows: ReturnType<typeof checkSpokenFoods>["rows"]) =>
  rows.map((row) =>
    [row.name, row.amount ?? "-", row.unit ?? "-", row.expiryDate ?? "-"].join(" | ")
  );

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
    ["en", "two 500g bags of flour", ["flour"], ["flour | 500 | gram | -"]],
    ["en", "milk, 2 litres", ["milk"], ["milk | - | - | -"]],
    ["en", "milk 18 litres December 18", ["milk"], ["milk | 18 | liter | -"]],
    // R1: names by place, an "and" inside one, never across a pause.
    ["en", "macaroni and cheese", ["macaroni and cheese"], ["macaroni and cheese | - | - | -"]],
    [
      "en",
      "green apples and green beans",
      ["green apples", "green beans"],
      ["green apples | - | - | -", "green beans | - | - | -"],
    ],
    ["en", "green apples and green beans", ["green apples"], ["green apples | - | - | -"]],
    ["de-formal", "Milch, Brot", ["Milch Brot"], ["Milch | - | - | -", "Brot | - | - | -"]],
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
      ["macaroni met kaas | - | - | -", "uien | 2 | - | -"],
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
      ["milk | - | - | -", "loaf of bread | 1 | - | -"],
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
      ["milk | - | - | 2026-12-18", "eggs | 2 | - | -"],
    ],
    ["en", "milk until Friday then two eggs", ["milk"], ["milk | - | - | 2026-12-18"]],
    ["en", "eggs six and milk", ["eggs", "milk"], ["eggs | - | - | -", "milk | - | - | -"]],
    ["en", "2% milk", ["milk"], ["milk | - | - | -"]],
    // Q3 to Q8: days it can't read, names with an amount or a day in them.
    ["en", "milk until 18.12.2026", ["milk"], ["milk | - | - | -"]],
    ["de-formal", "Milch bis 18.12.", ["Milch"], ["Milch | - | - | -"]],
    ["en", "milk 2026-12-18 and eggs", ["milk", "eggs"], ["milk | - | - | -", "eggs | - | - | -"]],
    ["en", "milk until the twenty fifth of December", ["milk"], ["milk | - | - | -"]],
    ["en", "two eggs", ["two eggs"], ["eggs | 2 | - | -"]],
    ["en", "a loaf of bread", ["a loaf of bread"], ["loaf of bread | 1 | - | -"]],
    ["en", "milk until Friday", ["milk until Friday"], ["milk | - | - | 2026-12-18"]],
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
    ["en", "milk until Friday, best before Saturday", ["milk"], ["milk | - | - | 2026-12-18"]],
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
    ["en", "two eggs please", ["eggs"], ["eggs | 2 | - | -"]],
    // A correction: the model names the food meant, the other words stay.
    ["en", "milk no wait oat milk", ["oat milk"], ["oat milk | - | - | -"]],
    ["nl", "boter, nee wacht, twee pakjes margarine", ["margarine"], ["margarine | 2 | pack | -"]],
  ])("%s: %s, %j", (locale, said, names, rows) => {
    expect(rowsOf(checkSpokenFoods(names, said, locale, units, now).rows)).toEqual(rows);
  });

  it.each<[string, string, string[], string]>([
    ["en", "uh milk um and then bread", ["milk", "bread"], "milk* and then bread*"],
    [
      "nl",
      "ik heb nog, eh, twee liter melk tot vrijdag hoor",
      ["melk"],
      "ik heb nog, twee* liter* melk* tot* vrijdag* hoor",
    ],
  ])("%s: marks the words of %s that became a food", (locale, said, names, marked) => {
    const { words } = checkSpokenFoods(names, said, locale, units, now);

    expect(words.map(({ word, used }) => (used ? `${word}*` : word)).join(" ")).toBe(marked);
  });
});
