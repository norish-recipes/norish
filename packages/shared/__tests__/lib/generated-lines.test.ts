import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";
import {
  fromOlderRelease,
  parseGroceryLine,
  parseIngredientLine,
} from "@norish/shared/lib/ingredient-line";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { formatUnit, normalizeUnit } from "@norish/shared/lib/unit-localization";

import { FOODS, generateStored, generateTexts } from "./generated-lines";

// The fixture holds today's readings. After a change that moves one on purpose, regenerate with
// `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
const SNAPSHOT = "./generated-lines.snapshot.jsonl";

const units = defaultUnits as UnitsMap;
const texts = generateTexts();
const stored = generateStored();
const cache = new Map<string, ReturnType<typeof parseIngredientLine>>();
const groceryCache = new Map<string, ReturnType<typeof parseGroceryLine>>();
const parse = (text: string) =>
  cache.get(text) ?? cache.set(text, parseIngredientLine(text, units)).get(text)!;
const parseGrocery = (text: string) =>
  groceryCache.get(text) ?? groceryCache.set(text, parseGroceryLine(text, units)).get(text)!;
const read = texts.map((generated) => ({
  ...generated,
  line: parse(generated.text),
  grocery: parseGrocery(generated.text),
}));
const out = stored.map((line) => ({ line, out: fromOlderRelease(line, units) }));

const json = (value: unknown) => JSON.stringify(value);
const lineJson = (
  line: { amount: unknown; amountMax?: unknown; unit: unknown; name: unknown } | null
) => line && json([line.amount, line.amountMax ?? null, line.unit, line.name]);
const isUnitWord = (word: string) => Object.hasOwn(units, normalizeUnit(word, units));
// A name that opens with a range word and a number ("or 3 EL Öl") reads as a range written back.
const RANGE_THEN_NUMBER = new RegExp(
  `^(?:${Object.values(RANGE_WORDS_BY_LANGUAGE).flat().join("|")})\\s+\\d`,
  "iu"
);
const LIST_MARKER = /^(?:[•●○◦▪■□◆◇‣⁃∙·⚫*–—-]\s*)+/u;

describe("generated lines", () => {
  it("covers the shapes the reviewers' generators found bugs with", () => {
    expect(read.length + out.length).toBeLessThan(1500);
    for (const food of Object.values(FOODS)) expect(isUnitWord(food)).toBe(false);
    for (const text of ["1,000 g Mehl", "1.000 g Mehl", "887,054 g Mehl", "1 c. à s. huile"]) {
      expect(texts.some((t) => t.text === text)).toBe(true);
    }
    expect(new Set(texts.map((t) => t.lang)).size).toBe(Object.keys(FOODS).length);
    expect(texts.some((t) => /\d ?[xX×] /.test(t.text))).toBe(true);
  });

  it("text the grocery editor writes back parses to the same amount", () => {
    const failures: string[] = [];

    for (const [at, { text, lang, grocery }] of read.entries()) {
      // Every third line: each parse costs about 2 ms.
      if (at % 3 || !grocery || RANGE_THEN_NUMBER.test(grocery.name)) continue;
      const edited = formatEditableIngredient(grocery, (unit, amount) =>
        formatUnit(unit, lang, units, amount)
      );
      const again = parseGrocery(edited);

      if ((again?.amount ?? null) !== grocery.amount) {
        failures.push(
          `${json(text)} -> ${lineJson(grocery)} -> ${json(edited)} -> ${lineJson(again)}`
        );
      }
    }
    expect(failures).toEqual([]);
  });

  it("a name never starts with a unit word the units map knows", () => {
    const failures: string[] = [];

    for (const { text, nameRule, line, grocery } of read) {
      for (const parsed of nameRule ? [line, grocery] : []) {
        const first = parsed?.name.split(/\s+/)[0] ?? "";

        if (first && !first.startsWith("(") && isUnitWord(first)) {
          failures.push(`${json(text)} -> ${lineJson(parsed)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("fromOlderRelease never changes a stored amount", () => {
    const failures = out
      .filter(({ line, out: after }) => String(after.amount) !== String(line.amount))
      .map(({ line, out: after }) => `${json(line)} -> ${json(after)}`);

    expect(failures).toEqual([]);
  });

  it("a grocery's name starts with # only where the text did, after its list marker", () => {
    const failures = read
      .filter(
        ({ text, grocery }) =>
          grocery?.name.startsWith("#") && !text.trim().replace(LIST_MARKER, "").startsWith("#")
      )
      .map(({ text, grocery }) => `${json(text)} -> ${lineJson(grocery)}`);

    expect(failures).toEqual([]);
  });

  it("reads every line as it does today", async () => {
    const lines = [
      ...read.map(({ text, line, grocery }) =>
        json([
          text,
          line && [line.amount, line.amountMax, line.unit, line.name],
          grocery && [grocery.amount, grocery.unit, grocery.name],
        ])
      ),
      ...out.map(({ line, out: after }) => json({ stored: line, read: after })),
    ].sort();

    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot(SNAPSHOT);
  });
});
