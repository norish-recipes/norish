import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { foldName } from "@norish/shared/lib/fold-name";
import { fromOlderRelease, parseIngredientLine } from "@norish/shared/lib/ingredient-line";
import { lineFoodText, lineMeaning } from "@norish/shared/lib/ingredient-text";
import { leadingUnitOf } from "@norish/shared/lib/recipe-nutrition";
import { VAGUE_UNITS } from "@norish/shared/lib/spelling-keys";
import { resolveUnit } from "@norish/shared/lib/units";

import { GOLDEN_LINES } from "./golden-lines";
import FROZEN from "./older-release-lines.json";

const units = defaultUnits as UnitsMap;

/** A stored line and what the readers before 0.28 (`lineFoodText`, nutrition's `leadingUnitOf`)
 * read from it, recorded by running them; the record outlives the readers. */
interface FrozenLine {
  source: string;
  stored: { amount: number | null; amountMax: number | null; unit: string | null; name: string };
  read: {
    foodText: string;
    meaning: string;
    /** The unit `lineFoodText`'s parse of amount and name found, where it parsed. */
    parsedUnit: string | null;
    /** The unit nutrition read: the stored unit's, else `leadingUnitOf`'s. */
    nutritionUnit: string | null;
  };
}

const frozen = FROZEN as FrozenLine[];

const isMapUnit = (unit: string | null | undefined) => !!unit && Object.hasOwn(units, unit);
const foodFold = (text: string) => foldName(text.replace(/(\d),(\d)/g, "$1.$2"));

describe("the frozen record of the readers before 0.28", () => {
  it.each(frozen)("$source: $stored.name", ({ stored, read }) => {
    const text = { text: stored.name, amount: stored.amount, unit: stored.unit };
    const count = stored.amount ?? NaN;
    const nutrition = stored.unit ? resolveUnit(stored.unit) : leadingUnitOf(stored.name);

    expect(lineFoodText(text, units)).toBe(read.foodText);
    expect(lineMeaning(text, units)).toBe(read.meaning);
    expect(nutrition?.id ?? null).toBe(read.nutritionUnit);
    expect(
      !stored.unit && Number.isFinite(count)
        ? (parseIngredientLine(`${count} ${stored.name}`, units)?.unit ?? null)
        : null
    ).toBe(read.parsedUnit);
  });
});

describe("fromOlderRelease reads a stored line as the readers before 0.28 did", () => {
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
      if (isMapUnit(read.parsedUnit) && read.foodText !== stored.name) {
        // The unit the parse read, and the food text it left, in the line's own words.
        expect(out.unit).toBe(read.parsedUnit);
        expect(foodFold(out.name)).toBe(foodFold(read.foodText));
      } else if (read.nutritionUnit && words.length > 1) {
        // A first word nutrition read as a mass or volume.
        expect(resolveUnit(out.unit)?.id).toBe(read.nutritionUnit);
        expect(out.name).toBe(words.slice(1).join(" "));
      } else {
        expect(out).toBe(stored);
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

  it.each(GOLDEN_LINES)("changes nothing on a line this release stores: $text", ({ line }) => {
    const once = fromOlderRelease(line, units);

    expect(fromOlderRelease(once, units)).toBe(once);
  });
});
