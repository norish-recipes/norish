import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";

const units = defaultUnits as UnitsMap;
// Wednesday 16 December 2026.
const now = new Date(2026, 11, 16, 12);

describe("checkSpokenFoods", () => {
  const spec = "two litres of milk best before Friday, a loaf of bread and six eggs";
  const nlSpec = "twee liter melk tot vrijdag, een brood en zes eieren";

  it.each<[string, string, string[], string[] | null]>([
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
    ["en", "chicken breast", ["chicken"], null],
    ["en", "chicken breast", ["chicken breast"], ["chicken breast | - | - | -"]],
    ["en", "two litres of semi skimmed milk", ["milk"], null],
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
    ["en", "milk and bread until Friday", ["milk"], null],
    ["en", "milk two litres", ["milk"], null],
    ["en", "milk until next Friday", ["milk"], null],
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
    ["en", "two 500g bags of flour", ["flour"], null],
    ["en", "milk, 2 litres", ["milk"], null],
    ["en", "milk 18 litres December 18", ["milk"], null],
    // R1: names by place, an "and" inside one, never across a pause.
    ["en", "macaroni and cheese", ["macaroni and cheese"], ["macaroni and cheese | - | - | -"]],
    [
      "en",
      "green apples and green beans",
      ["green apples", "green beans"],
      ["green apples | - | - | -", "green beans | - | - | -"],
    ],
    ["en", "green apples and green beans", ["green apples"], null],
    ["de-formal", "Milch, Brot", ["Milch Brot"], null],
    [
      "nl",
      "macaroni met kaas en twee uien",
      ["macaroni met kaas", "uien"],
      ["macaroni met kaas | - | - | -", "uien | 2 | - | -"],
    ],
    ["nl", "macaroni met kaas en twee uien", ["macaroni met kaas en twee uien"], null],
    // Foods lost, doubled, joined, out of order or not said.
    ["en", "milk and bread", ["milk bread"], null],
    ["en", "milk and bread", ["milk", "milk", "bread"], null],
    ["nl", "melk en brood", ["brood", "melk"], null],
    ["en", "milk and bread", ["milk", "butter"], null],
    ["en", "milk and some stuff", ["milk"], null],
    ["en", "milk and a loaf of bread", ["milk and a loaf of bread"], null],
    ["en", "fish and chips", ["fish and chips"], ["fish and chips | - | - | -"]],
    ["en", "milk", [], null],
    ["en", "milk", ["  "], null],
    // P2 to P4: days and amounts bound to the wrong food.
    ["en", "best before Friday, milk", ["milk"], null],
    ["de-formal", "bis Freitag die Milch", ["Milch"], null],
    ["en", "milk until Friday then two eggs", ["milk", "eggs"], null],
    ["en", "milk until Friday then two eggs", ["milk"], null],
    ["en", "eggs six and milk", ["eggs", "milk"], null],
    ["en", "2% milk", ["milk"], null],
    // Q3 to Q8: days it can't read, names with an amount or a day in them.
    ["en", "milk until 18.12.2026", ["milk"], null],
    ["de-formal", "Milch bis 18.12.", ["Milch"], null],
    ["en", "milk 2026-12-18 and eggs", ["milk", "eggs"], null],
    ["en", "milk until the twenty fifth of December", ["milk"], null],
    ["en", "two eggs", ["two eggs"], null],
    ["en", "a loaf of bread", ["a loaf of bread"], null],
    ["en", "milk until Friday", ["milk until Friday"], null],
    ["en", "Friday pizza", ["Friday pizza"], ["Friday pizza | - | - | -"]],
    ["en", "Friday pizza", ["pizza"], null],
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
    ["en", "milk until Friday, best before Saturday", ["milk"], null],
    ["en", "milk, Friday or so", ["milk"], null],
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
      null,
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
    ["en", "cream of tartar", ["tartar"], null],
    ["en", "a tin of tomatoes", ["tomatoes"], ["tomatoes | 1 | can | -"]],
    ["nl", "sap van sinaasappels", ["sinaasappels"], null],
    ["es", "leche de coco", ["coco"], null],
    ["es", "un cartón de leche", ["leche"], ["leche | 1 | - | -"]],
    ["fr", "jus de pomme", ["pomme"], null],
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
    ["en", "bread next Monday", ["bread"], null],
    ["pt-BR", "carne de segunda", ["carne"], null],
  ])("%s: %s, %j", (locale, said, names, rows) => {
    expect(
      checkSpokenFoods(names, said, locale, units, now)?.map((row) =>
        [row.name, row.amount ?? "-", row.unit ?? "-", row.expiryDate ?? "-"].join(" | ")
      ) ?? null
    ).toEqual(rows);
  });
});
