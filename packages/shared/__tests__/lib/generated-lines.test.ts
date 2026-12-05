import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";
import {
  fromOlderRelease,
  parseGroceryLine,
  withoutListMarkers,
} from "@norish/shared/lib/ingredient-line";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { formatUnit, normalizeUnit } from "@norish/shared/lib/unit-localization";

import {
  FOODS,
  generateStored,
  generateTexts,
  MARKED_AMOUNT,
  parse,
  TYPED_ZERO,
} from "./generated-lines";

// The fixture holds today's readings. After a change that moves one on purpose, regenerate with
// `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
const SNAPSHOT = "./generated-lines.snapshot.jsonl";

const units = defaultUnits as UnitsMap;
const texts = generateTexts();
const stored = generateStored();
const groceryCache = new Map<string, ReturnType<typeof parseGroceryLine>>();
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
/** A range's remnant at the front of a stored name ("-1,500 g", "bis 2 EL") and its number. */
const REMNANT = new RegExp(
  `^(?:[-–—~−‐〜]|(?:${Object.values(RANGE_WORDS_BY_LANGUAGE).flat().join("|")})\\s)\\s*(\\d+(?:[.,]\\d+)?)`,
  "iu"
);

describe("generated lines", () => {
  it("covers the shapes the reviewers' generators found bugs with", () => {
    expect(read.length + out.length).toBeLessThan(1500);
    for (const food of Object.values(FOODS)) expect(isUnitWord(food)).toBe(false);
    for (const text of ["1,000 g Mehl", "1.000 g Mehl", "887,054 g Mehl", "1⅛ g Mehl"]) {
      expect(texts.some((t) => t.text === text)).toBe(true);
    }
    expect(new Set(texts.map((t) => t.lang)).size).toBe(Object.keys(FOODS).length);
    expect(texts.some((t) => /\d ?[xX×] /.test(t.text))).toBe(true);
  });

  it("generates the same lines on every call", () => {
    expect(generateTexts()).toEqual(texts);
    expect(generateStored()).toEqual(stored);
  });

  it("text the grocery editor writes back parses to the same line", () => {
    const failures: string[] = [];

    for (const { text, lang, grocery } of read) {
      // A typed zero ("0 EL Öl") keeps today's reading, which no editor text writes back.
      if (!grocery || TYPED_ZERO.test(text)) continue;
      const edited = formatEditableIngredient(grocery, (unit, amount) =>
        formatUnit(unit, lang, units, amount)
      );
      const again = parseGrocery(edited);

      if (json(again) !== json(grocery)) {
        failures.push(
          `${json(text)} -> ${lineJson(grocery)} -> ${json(edited)} -> ${lineJson(again)}`
        );
      }
    }
    expect(failures).toEqual([]);
  });

  // Every language reads amounts its own way; the editors write theirs with a dot.
  it.each(Object.keys(FOODS))(
    "text the grocery editor writes back parses the same in %s",
    (lang) => {
      const failures: string[] = [];

      for (const { text } of texts) {
        if (!MARKED_AMOUNT.test(text) || TYPED_ZERO.test(text)) continue;
        const grocery = parseGroceryLine(text, units, lang);

        if (!grocery) continue;
        const edited = formatEditableIngredient(grocery, (unit, amount) =>
          formatUnit(unit, lang, units, amount)
        );
        const again = parseGroceryLine(edited, units, lang);

        if (json(again) !== json(grocery)) {
          failures.push(
            `${json(text)} -> ${lineJson(grocery)} -> ${json(edited)} -> ${lineJson(again)}`
          );
        }
      }
      expect(failures).toEqual([]);
    }
  );

  it("a name never starts with a unit word the units map knows", () => {
    const failures: string[] = [];

    for (const { text, line, grocery } of read) {
      for (const parsed of [line, grocery]) {
        const first = parsed?.name.split(/\s+/)[0] ?? "";

        if (first && isUnitWord(first)) failures.push(`${json(text)} -> ${lineJson(parsed)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('reads "c. de café" as a cup, not a teaspoon', () => {
    const cafe = read.filter(({ text }) => /\d c\. de café/.test(text));

    expect(cafe.length).toBeGreaterThan(0);
    for (const { line } of cafe) {
      expect(line).toMatchObject({ unit: "cup", name: expect.stringMatching(/^de café/) });
    }
  });

  it("fromOlderRelease keeps the amount, reads a remnant's number as a decimal and is done", () => {
    const failures = out
      .filter(({ line, out: after }) => {
        const remnant = REMNANT.exec(line.name)?.[1];
        const upper = remnant == null ? null : Number(remnant.replace(",", "."));
        const recovered = after.amountMax != null && line.amountMax == null;

        return (
          String(after.amount) !== String(line.amount) ||
          (recovered && (after.amountMax !== upper || !(upper! > Number(line.amount)))) ||
          (after.unit !== line.unit && !Object.hasOwn(units, after.unit ?? "")) ||
          json(fromOlderRelease(after, units)) !== json(after)
        );
      })
      .map(({ line, out: after }) => `${json(line)} -> ${json(after)}`);

    expect(out.some(({ out: after }) => after.amountMax != null && after.amount === 1)).toBe(true);
    expect(failures).toEqual([]);
  });

  it("a grocery's name starts with # only where the text did, after its list marker", () => {
    const failures = read
      .filter(
        ({ text, grocery }) =>
          grocery?.name.startsWith("#") && !withoutListMarkers([text])[0]!.startsWith("#")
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
