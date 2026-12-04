import { unitsOfMeasure } from "parse-ingredient";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { MeasurementSystem } from "@norish/shared/contracts";

import { parseIngredientWithDefaults } from "./helpers";
import { foldUnitWord, storedUnit } from "./unit-localization";

/** A recipe line as it is stored. A heading is `name: "# Title"`. */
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
 * The line's name, a source's own heading ("For the sauce:", "## SAUCE") in the "# Title" form. A
 * flagged line with a colon or comma before its end still names a food ("For serving: ice cream").
 */
function headingOrName({ description, isGroupHeader, quantity }: ParsedText): string {
  const isHeading =
    description.startsWith("#") ||
    (isGroupHeader && quantity == null && !/[:,]./.test(description));

  return isHeading ? `# ${description.replace(/^#+/, "").replace(/:$/, "").trim()}` : description;
}

/** The map's unit for the word first, then the parser's id when the map has it, else the word. */
function unitOf({ unitOfMeasure, unitOfMeasureID: id }: ParsedText, units: UnitsMap) {
  const word = storedUnit(unitOfMeasure, units);

  if (word && Object.hasOwn(units, word)) return word;

  return id && Object.hasOwn(units, id) ? id : word;
}

function toLine(parsed: ParsedText, units: UnitsMap): IngredientLine {
  return {
    amount: parsed.quantity ?? null,
    amountMax: null,
    unit: unitOf(parsed, units),
    name: headingOrName(parsed),
  };
}

/** A list's lines as stored lines, with the list-wide rules (list markers) applied. */
export function parseIngredientLines(
  lines: string | readonly string[],
  units: UnitsMap
): IngredientLine[] {
  return parseIngredientWithDefaults([lines].flat(), units).map((parsed) => toLine(parsed, units));
}

/** A parsed line as a recipe's ingredient, in `systemUsed` at `order`. */
export function recipeIngredientOf(
  line: Pick<IngredientLine, "amount" | "unit" | "name">,
  systemUsed: MeasurementSystem,
  order: number
) {
  return {
    ingredientId: null,
    ingredientName: line.name,
    amount: line.amount,
    unit: line.unit,
    systemUsed,
    order,
  };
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
