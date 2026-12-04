import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { foldName } from "@norish/shared/lib/fold-name";
import { fromOlderRelease, parseIngredientLine } from "@norish/shared/lib/ingredient-line";
import { VAGUE_UNITS } from "@norish/shared/lib/spelling-keys";
import { resolveUnit } from "@norish/shared/lib/units";

import { GOLDEN_LINES } from "./golden-lines";
import FROZEN from "./older-release-lines.json";

const units = defaultUnits as UnitsMap;

/** A stored line and what the readers before 0.28 (`lineFoodText`, nutrition's `leadingUnitOf`)
 * read from it, recorded by running them before they were deleted. */
interface FrozenLine {
  source: string;
  stored: { amount: number | null; amountMax: number | null; unit: string | null; name: string };
  read: {
    foodText: string;
    /** The unit `lineFoodText`'s parse of amount and name found, where it parsed. */
    parsedUnit: string | null;
    /** The unit nutrition read: the stored unit's, else `leadingUnitOf`'s. */
    nutritionUnit: string | null;
  };
}

const frozen = FROZEN as FrozenLine[];

const isMapUnit = (unit: string | null | undefined) => !!unit && Object.hasOwn(units, unit);
const foodFold = (text: string) => foldName(text.replace(/(\d),(\d)/g, "$1.$2"));

/** Lines the readers read a unit from that the upgrade leaves alone: their name doesn't split as
 * written into unit words and a food, the food starts with a digit, or the amounts differ. */
const LEFT_ALONE = [
  [2, "-1 cups milk"],
  [1, "(14-oz) can tomatoes"],
  [400, "-500g Mehl"],
  [1, "-2EL Öl"],
  [100, "g #foo"],
  [0, "EL Öl"],
  [1, "cup 2% milk"],
  [0.5, "lt Milch"],
] as const;

const isLeftAlone = ({ amount, name }: FrozenLine["stored"]) =>
  LEFT_ALONE.some(([leftAmount, leftName]) => leftAmount === amount && leftName === name);

describe("fromOlderRelease reads a stored line as the readers before 0.28 did, or leaves it", () => {
  it.each(frozen)("$source: $stored.name", ({ stored, read }) => {
    const out = fromOlderRelease(stored, units);
    const words = stored.name.trim().split(/\s+/);

    if (
      stored.amountMax !== null ||
      stored.name.trim().startsWith("#") ||
      /[\r\n]/.test(stored.name)
    ) {
      expect(out).toBe(stored);
    } else if (stored.unit) {
      expect(out.name).toBe(stored.name);
      if (out.unit !== stored.unit) {
        expect(isMapUnit(out.unit)).toBe(true);
        if (read.nutritionUnit) expect(resolveUnit(out.unit)?.id).toBe(read.nutritionUnit);
      }
    } else if (stored.amount !== null) {
      const parsed = isMapUnit(read.parsedUnit) && read.foodText !== stored.name;
      const measured = !parsed && !!read.nutritionUnit && words.length > 1;

      if (out === stored) {
        expect(isLeftAlone(stored) || (!parsed && !measured)).toBe(true);
      } else if (parsed) {
        // The unit the parse read, and the food text it left, in the line's own words.
        expect(out.unit).toBe(read.parsedUnit);
        expect(foodFold(out.name)).toBe(foodFold(read.foodText));
      } else {
        // A first word nutrition read as a mass or volume, a spelling in the map.
        expect(measured).toBe(true);
        expect(resolveUnit(out.unit)?.id).toBe(read.nutritionUnit);
        expect(out.name).toBe(words.slice(1).join(" "));
      }
    } else if (out !== stored) {
      // No amount: only a unit that needs none, read off the front.
      expect(VAGUE_UNITS.has(out.unit ?? "")).toBe(true);
      expect(foodFold(stored.name).endsWith(foodFold(out.name))).toBe(true);
    }
    expect(out.amount).toBe(stored.amount);
  });

  it.each(frozen)("changes nothing the second time: $source: $stored.name", ({ stored }) => {
    const once = fromOlderRelease(stored, units);

    expect(fromOlderRelease(once, units)).toBe(once);
  });

  // The two families this release stores that fromOlderRelease rewrites (only on pre-0.28 rows or
  // archives without lineFormat: 2): three amounts (lost range) and a unit written before the amount.
  const LOOKS_LIKE_A_LOST_RANGE = [
    "1-2-3 cups milk",
    "1 - 2 - 3 cups milk",
    "1-2−3 cups milk",
    "1 to 2 to 3 cups milk",
  ];
  const UNIT_BEFORE_AMOUNT = [
    ["EL 2 Öl", { amount: 2, amountMax: null, unit: null, name: "EL Öl" }, "tablespoon", "Öl"],
    ["g 100 Mehl", { amount: 100, amountMax: null, unit: null, name: "g Mehl" }, "gram", "Mehl"],
    ["cup 1 milk", { amount: 1, amountMax: null, unit: null, name: "cup milk" }, "cup", "milk"],
    [
      "Dose 1 Tomaten",
      { amount: 1, amountMax: null, unit: null, name: "Dose Tomaten" },
      "can",
      "Tomaten",
    ],
    ["cups 1-2 milk", { amount: 1, amountMax: null, unit: null, name: "cups milk" }, "cup", "milk"],
  ] as const;

  it.each(GOLDEN_LINES.filter(({ text }) => !LOOKS_LIKE_A_LOST_RANGE.includes(text)))(
    "changes nothing on a line this release stores: $text",
    ({ line }) => {
      expect(fromOlderRelease(line, units)).toBe(line);
    }
  );

  it.each(LOOKS_LIKE_A_LOST_RANGE)("reads %s, stored by this release, as a lost range", (text) => {
    const line = GOLDEN_LINES.find((golden) => golden.text === text)!.line;

    expect(fromOlderRelease(line, units)).toEqual({
      ...line,
      amountMax: 3,
      unit: "cup",
      name: "milk",
    });
  });

  it.each(UNIT_BEFORE_AMOUNT)(
    "heals %s, stored by this release with the unit before the amount",
    (text, stored, unit, name) => {
      const line = parseIngredientLine(text, units)!;

      expect(line).toEqual(stored);
      expect(fromOlderRelease(line, units)).toEqual({ ...line, unit, name });
    }
  );
});
