import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";
import {
  fromOlderRelease,
  parseGroceryLine,
  parseIngredientLine,
  parseIngredientLines,
  withoutListMarkers,
} from "@norish/shared/lib/ingredient-line";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { formatUnit, normalizeUnit } from "@norish/shared/lib/unit-localization";

import {
  FOODS,
  generateLists,
  generateStored,
  generateTexts,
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

  it("a name never starts with a unit word the units map knows", () => {
    const failures: string[] = [];

    for (const { text, line, grocery } of read) {
      for (const parsed of [line, grocery]) {
        const first = parsed?.name.split(/\s+/)[0] ?? "";
        // A unit with no food after it ("2 × g" as "2 g") keeps its word as the name, as it did.
        const unitAlone = parsed?.name === first && text.endsWith(` ${first}`);

        if (first && isUnitWord(first) && !unitAlone)
          failures.push(`${json(text)} -> ${lineJson(parsed)}`);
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

const MARKS = [undefined, ",", "."] as const;
// Parsed outside the tests' timer.
const editedWithMarks = read.flatMap(({ text, lang, line }) => {
  if (!line || line.amountMax != null || TYPED_ZERO.test(text)) return [];
  const edited = formatEditableIngredient(line, (unit, amount) =>
    formatUnit(unit, lang, units, amount)
  );

  return MARKS.flatMap((mark) => {
    const again = mark ? parseIngredientLine(edited, units, mark) : parse(edited);

    return json(again) === json(line)
      ? []
      : [`${mark} ${json(text)} -> ${json(edited)} -> ${lineJson(again)}`];
  });
});

describe("generated lists", () => {
  // Read outside the tests' timer: a parse costs about 2 ms, and each list is read three times.
  const lists = generateLists(160).map((list) => ({
    ...list,
    read: parseIngredientLines(list.lines, units),
    alone: list.lines.map(parse),
    // Reversed, after a line with no amount.
    again: parseIngredientLines(["Salz und Pfeffer", ...list.lines].reverse(), units),
  }));
  /** The leading amounts of a line that are written as a thousand would be: "1.000", "1,125". */
  const thousandsShaped = (text: string) =>
    /^([1-9]\d{0,2}[.,]\d{3})(?:\s*(?:[-–—~−‐〜]|\s\p{L}+\s)\s*([1-9]\d{0,2}[.,]\d{3}))?(?![\d.,])/u
      .exec(text)
      ?.slice(1)
      .filter(Boolean) ?? [];
  const values = (line: { amount: number | null; amountMax: number | null } | null) =>
    [line?.amount, line?.amountMax].filter((value) => value != null);

  it("covers every kind of list, 2 to 12 lines long", () => {
    expect(new Set(lists.map(({ mark }) => mark)).size).toBe(4);
    expect(Math.min(...lists.map(({ lines }) => lines.length))).toBe(2);
    expect(Math.max(...lists.map(({ lines }) => lines.length))).toBe(12);
    expect(lists.some(({ mark, lines }) => mark === "comma" && lines.some(thousandsShaped))).toBe(
      true
    );
    expect(generateLists(160).map(({ lines }) => lines)).toEqual(lists.map(({ lines }) => lines));
  });

  it("reads a list with both marks or neither line by line, as today", () => {
    const failures = lists
      .filter(({ mark }) => mark === "both" || mark === "neither")
      .flatMap(({ lines, read, alone }) =>
        lines.filter((_, i) => json(read[i]) !== json(alone[i]))
      );

    expect(failures).toEqual([]);
  });

  it("reads a line the same wherever it stands, and with a line of no amount added", () => {
    const failures = lists
      .filter(({ read, again }) => json(again.slice(0, -1).reverse()) !== json(read))
      .map(({ lines }) => json(lines));

    expect(failures).toEqual([]);
  });

  it("changes a marked list's line only where its amount is written as a thousand", () => {
    let changed = 0;
    const failures = lists
      .filter(({ mark }) => mark === "comma" || mark === "dot")
      .flatMap(({ mark, lines, read, alone }) =>
        lines.flatMap((text, i) => {
          if (json(read[i]) === json(alone[i])) return [];
          // A comma list reads "1.000" as 1000 and "1,125" as 1.125; a dot list "1,125" as 1125.
          const expected = thousandsShaped(text).map((token) =>
            Number(
              mark === "comma" && token.includes(",")
                ? token.replace(",", ".")
                : token.replace(/[.,]/, "")
            )
          );
          changed++;

          return values(read[i]).every(
            (value) => expected.includes(value) || values(alone[i]).includes(value)
          )
            ? []
            : [`${mark} ${json(text)} -> ${lineJson(read[i])} (alone ${lineJson(alone[i])})`];
        })
      );

    expect(changed).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });

  it("text the grocery editor writes for a line parses back to it with either mark", () => {
    expect(editedWithMarks).toEqual([]);
  });
});
