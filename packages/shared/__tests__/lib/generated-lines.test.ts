import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { formatEditableIngredient } from "@norish/shared/lib/grocery-lines";
import {
  fromOlderRelease,
  parseGroceryLine,
  parseIngredientLine,
  parseIngredientLines,
  sizesOutside,
  withoutListMarkers,
  withSizeInName,
} from "@norish/shared/lib/ingredient-line";
import { RANGE_WORDS_BY_LANGUAGE } from "@norish/shared/lib/range-words";
import { formatUnit, normalizeUnit } from "@norish/shared/lib/unit-localization";

import {
  FOODS,
  generateLists,
  generateSizeTexts,
  generateStored,
  generateTexts,
  lineJson,
  parse,
  SIZE_WORDS,
  TYPED_ZERO,
} from "./generated-lines";

// The fixture holds today's readings. After a change that moves one on purpose, regenerate with
// `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
const SNAPSHOT = "./generated-lines.snapshot.jsonl";

const units = defaultUnits as UnitsMap;
const texts = [...generateTexts(), ...generateSizeTexts()];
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
const isUnitWord = (word: string) => Object.hasOwn(units, normalizeUnit(word, units));
const isSizeWord = (word: string | null | undefined) =>
  SIZE_WORDS.includes(word?.toLowerCase() ?? "");
/** A size word right after a line's leading amount or range, before more words. */
const SIZE_AFTER_AMOUNT = new RegExp(
  `^\\d[\\d.,/]*(?:(?:\\s*-\\s*|\\s+bis\\s+)\\d[\\d.,/]*)?\\s*(${[...SIZE_WORDS]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(".", "\\."))
    .join("|")})(?=\\s+\\S)`,
  "i"
);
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
    expect([...generateTexts(), ...generateSizeTexts()]).toEqual(texts);
    expect(generateStored()).toEqual(stored);
  });

  it("text the grocery editor writes back parses to the same line", () => {
    const failures: string[] = [];

    for (const { text, lang, grocery } of read) {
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

  it("a size word is never a unit unless the map defines it", () => {
    const withSizes: UnitsMap = {
      ...units,
      size: {
        short: [{ locale: "en", name: "size" }],
        plural: [{ locale: "en", name: "sizes" }],
        alternates: SIZE_WORDS,
      },
    };
    const failures: string[] = [];
    let sized = 0;

    for (const { text, line, grocery } of read) {
      const size = SIZE_AFTER_AMOUNT.exec(text)?.[1];

      for (const parsed of [line, grocery]) {
        // As written, in the name ("2 Large eggs" is 2 "Large eggs"), or a map unit's first word.
        const inName =
          parsed?.name.startsWith(size ?? "") || Object.hasOwn(units, parsed?.unit ?? "");

        if (isSizeWord(parsed?.unit) || !inName) {
          failures.push(`${json(text)} -> ${lineJson(parsed)}`);
        }
      }
      if (!size) continue;
      sized++;
      // A map that spells the word reads it as its unit.
      const spelled = parseIngredientLine(text, withSizes);

      if (isSizeWord(spelled?.name.split(/\s+/)[0])) {
        failures.push(`${json(text)} with the word in the map -> ${lineJson(spelled)}`);
      }
    }
    expect(sized).toBeGreaterThan(30);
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

        // A size unit ("Large") opens the name as stored, unless a map unit then starts it.
        const sizeMoved =
          isSizeWord(line.unit) &&
          after.unit === null &&
          after.name === `${line.unit} ${line.name}`;

        return (
          String(after.amount) !== String(line.amount) ||
          (recovered && (after.amountMax !== upper || !(upper! > Number(line.amount)))) ||
          (after.unit !== line.unit && !Object.hasOwn(units, after.unit ?? "") && !sizeMoved) ||
          (isSizeWord(line.unit) && (after.amountMax ?? null) !== (line.amountMax ?? null)) ||
          (isSizeWord(after.unit) && after.unit === line.unit) ||
          json(fromOlderRelease(after, units)) !== json(after)
        );
      })
      .map(({ line, out: after }) => `${json(line)} -> ${json(after)}`);

    expect(out.some(({ out: after }) => after.amountMax != null && after.amount === 1)).toBe(true);
    expect(failures).toEqual([]);
  });

  it("the upgrade's re-run from a 0.28 RC selects no line today's parse stores", () => {
    // Lines today's parse stores that `fromOlderRelease` would read as an older release's.
    const older = ["1-2-3 cups milk", "EL 2 Öl"].map(parse);
    const lines = [
      ...read.map(({ line }) => line),
      ...older,
      ...["2 x EL Öl", "1 or 2 or 3 EL Öl", "2-1 cups milk", "2 EL", "# Sauce"].map(parse),
      ...generateLists().flatMap(({ lines: list }) => parseIngredientLines(list, units)),
    ].flatMap((line) => (line ? [line] : []));
    const selected = lines.filter(
      (line) =>
        withSizeInName(line, units) !== line ||
        sizesOutside(units).includes(line.unit?.toLowerCase() ?? "")
    );

    expect(older.every((line) => fromOlderRelease(line!, units) !== line)).toBe(true);
    expect(selected.map((line) => lineJson(line))).toEqual([]);
  });

  it("moves a size the same in the upgrade and a recipe write, into the name or a unit spelled with it", () => {
    const moves = [
      ...texts.filter((_, at) => at % 20 === 0).map(({ text }) => text),
      "pinch salt",
      "splash of milk",
    ]
      .flatMap((name) =>
        ["large", "Large", "sm.", "MED"].flatMap((unit) =>
          [2, "2.000", null].flatMap((amount) =>
            [null, 3].map((amountMax) => ({ amount, amountMax, unit, name }))
          )
        )
      )
      .map((line) => ({ line, moved: withSizeInName(line, units) }));
    const failures = moves
      .filter(({ line, moved }) => {
        const literal = `${line.unit} ${line.name}`;
        const into =
          moved.unit === null
            ? moved.name === literal
            : Object.hasOwn(units, moved.unit) && literal.endsWith(` ${moved.name}`);

        return (
          json(moved) !== json(fromOlderRelease(line, units)) ||
          (moved !== line && !into) ||
          moved.amount !== line.amount ||
          moved.amountMax !== line.amountMax
        );
      })
      .map(({ line, moved }) => `${json(line)} -> ${json(moved)}`);

    expect(moves.some(({ moved }) => moved.unit !== null)).toBe(true);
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

// Parsed outside the tests' timer.
const editedRecipeLines = read.flatMap(({ text, lang, line }) => {
  if (!line || line.amountMax != null || TYPED_ZERO.test(text)) return [];
  const edited = formatEditableIngredient(line, (unit, amount) =>
    formatUnit(unit, lang, units, amount)
  );
  const again = parse(edited);

  return json(again) === json(line)
    ? []
    : [`${json(text)} -> ${json(edited)} -> ${lineJson(again)}`];
});

/** A line's leading amount, or both ends of its leading range. */
const LEADING = /^([\d.,]+)(?:(\s*[-–—~−‐〜]\s*|\s+\p{L}+\s+)([\d.,]+))?(?![\d.,])/u;

/** A line that makes a list comma-decimal. */
const COMMA_LINE = "0,5 l Milch";

describe("generated lists", () => {
  // Read outside the tests' timer: a parse costs about 2 ms, and each line is read about four times.
  const lists = generateLists().map((list) => ({
    ...list,
    read: parseIngredientLines(list.lines, units),
    // Each line alone, or in a comma-decimal list beside the comma line only.
    expected: list.lines.map((text) =>
      list.shows === "comma" ? parseIngredientLines([COMMA_LINE, text], units)[1]! : parse(text)
    ),
    // Reversed, after a line with no amount.
    again: parseIngredientLines(["Salz und Pfeffer", ...list.lines].reverse(), units),
  }));

  it("covers every kind of list, 2 to 12 lines long", () => {
    expect(new Set(lists.map(({ shows }) => shows)).size).toBe(4);
    expect(Math.min(...lists.map(({ lines }) => lines.length))).toBe(2);
    expect(Math.max(...lists.map(({ lines }) => lines.length))).toBe(12);
    // A comma-decimal list reads some line otherwise than alone.
    expect(
      lists.some(({ shows, lines, read }) =>
        shows === "comma" ? read.some((line, i) => json(line) !== json(parse(lines[i]!))) : false
      )
    ).toBe(true);
    expect(generateLists().map(({ lines }) => lines)).toEqual(lists.map(({ lines }) => lines));
  });

  it("reads a comma-decimal list's line as beside one comma line, any other line alone", () => {
    const failures = lists.flatMap(({ shows, lines, read, expected }) =>
      lines.flatMap((text, i) =>
        json(read[i]) === json(expected[i])
          ? []
          : [`${shows} ${json(text)} -> ${lineJson(read[i]!)} in ${json(lines)}`]
      )
    );

    expect(failures).toEqual([]);
  });

  it("reads a comma-decimal list's thousand as written without its dot, and its comma as a dot", () => {
    // "1.000 g Mehl" reads as "1000 g Mehl" alone, "1,125 g Mehl" as "1.125 g Mehl". A range counts
    // only when both its ends are rewritten: with one, the range rule chooses between readings.
    const plainly = (token = "") =>
      /^[1-9]\d{0,2}\.\d\d0$/.test(token)
        ? token.replace(".", "")
        : /^[1-9]\d{0,2},\d{3}$/.test(token)
          ? token.replace(",", ".")
          : token;
    const checked: string[] = [];
    const failures = lists
      .filter(({ shows }) => shows === "comma")
      .flatMap(({ lines, read }) =>
        lines.flatMap((text, i) => {
          const m = LEADING.exec(text);
          const ends = m ? [m[1]!, m[3]].filter((end) => end != null) : [];

          if (!m || !ends.every((end) => plainly(end) !== end)) return [];
          const rewritten = `${plainly(m[1])}${m[2] ?? ""}${plainly(m[3])}${text.slice(m[0].length)}`;

          checked.push(text);

          return json(read[i]) === json(parseIngredientLine(rewritten, units))
            ? []
            : [`${json(text)} -> ${lineJson(read[i]!)}, ${json(rewritten)} alone`];
        })
      );

    expect(checked.length).toBeGreaterThan(10);
    expect(failures).toEqual([]);
  });

  it("reads a line the same wherever it stands, and with a line of no amount added", () => {
    const failures = lists
      .filter(({ read, again }) => json(again.slice(0, -1).reverse()) !== json(read))
      .map(({ lines }) => json(lines));

    expect(failures).toEqual([]);
  });

  it("text the grocery editor writes for a recipe line parses back to it", () => {
    expect(editedRecipeLines).toEqual([]);
  });
});
