import { unitsOfMeasure } from "parse-ingredient";

import type { UnitsMap } from "@norish/config/zod/server-config";

import { parseIngredientWithDefaults } from "./helpers";
import { foldUnitWord, normalizeUnit } from "./unit-localization";

/** A recipe line as it is stored. A heading is `name: "# Title"` with no amount and no unit. */
export interface IngredientLine {
  amount: number | null;
  /** The upper end of a range ("1-2 EL"); null until ranges are kept. */
  amountMax: number | null;
  /** A unit id of the units map, or the word as written when the map doesn't know it. */
  unit: string | null;
  name: string;
}

type ParsedText = ReturnType<typeof parseIngredientWithDefaults>[number];

/**
 * Whether a parsed line is a source's own heading ("For the sauce:", "## SAUCE"). A flagged line
 * with a colon or comma before its end still names a food ("For serving: ice cream").
 */
function isHeading({ description, isGroupHeader, quantity }: ParsedText): boolean {
  return (
    description.startsWith("#") || (isGroupHeader && quantity == null && !/[:,]./.test(description))
  );
}

function toLine(parsed: ParsedText, units: UnitsMap): IngredientLine {
  if (isHeading(parsed)) {
    const title = parsed.description.replace(/^#+/, "").replace(/:$/, "").trim();

    return { amount: null, amountMax: null, unit: null, name: `# ${title}` };
  }

  return {
    amount: parsed.quantity ?? null,
    amountMax: null,
    unit: normalizeUnit(parsed.unitOfMeasure ?? "", units) || null,
    name: parsed.description,
  };
}

/** A list's lines as stored lines, with the list-wide rules (list markers) applied. */
export function parseIngredientLines(
  lines: string | readonly string[],
  units: UnitsMap
): IngredientLine[] {
  return parseIngredientWithDefaults([lines].flat(), units).map((parsed) => toLine(parsed, units));
}

/** One line of text as a stored line; null for a blank one. */
export function parseIngredientLine(text: string, units: UnitsMap): IngredientLine | null {
  return parseIngredientLines(text, units)[0] ?? null;
}

/** The parser's own id for a unit word the units map may not know ("qt" is "quart"), or null. */
export function libraryUnitId(word: string): string | null {
  const folded = foldUnitWord(word);
  const match = Object.entries(unitsOfMeasure).find(([id, { short, plural, alternates }]) =>
    [id, short, plural, ...(alternates ?? [])].some((name) => foldUnitWord(name) === folded)
  );

  return match?.[0] ?? null;
}
