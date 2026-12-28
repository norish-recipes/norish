import type { UnitsMap } from "@norish/config/zod/server-config";

import type { LineWithFoods } from "./line-foods";
import type { HeldFood } from "./pantry";
import type { SpellingRules } from "./spelling-keys";
import {
  parseEditedGroceryLine,
  STAND_IN_FOOD,
  storedUnit,
  thousandOf,
  withoutListMarkers,
} from "./ingredient-line";
import { readTypedFoods } from "./pantry";
import { linkedRecipeIds } from "./recipe-links";
import { ingredientAliasFold, VAGUE_UNITS } from "./spelling-keys";
import { VULGAR_FRACTIONS } from "./unit-localization";

/** A recipe's ingredient line as the groceries panel reads it. */
export type GroceryIngredient = LineWithFoods & {
  id: string;
  ingredientName: string;
  amount: number | null;
  unit: string | null;
  systemUsed: string;
  order: number;
};

/** A line as the person edited it in the panel: only text, matched to a food by its name. */
export type EditedIngredient = {
  name: string;
  amount: number | null;
  unit: string | null;
};

/** The ids of the recipes a set of lines links to, each once. */
export function extractLinkedRecipeIds(ingredients: GroceryIngredient[]) {
  return linkedRecipeIds(ingredients.map((ingredient) => ingredient.ingredientName ?? ""));
}

/** Whether a line names a food: not a heading, not a link to a recipe, not a tool. */
export function isGroceryIngredient(ingredient: GroceryIngredient) {
  const name = ingredient.ingredientName?.trim() ?? "";

  return !name.startsWith("#") && !name.includes("(id:") && name && ingredient.ingredientId;
}

/** A leading zero amount ("0", "0.0", "0,0", "0×", glued or spaced): an amount that says none. */
const ZERO_AMOUNT = new RegExp(
  `^\\s*0+(?:[.,]0+)?(?=[\\s×]|\\p{L}|$)(?!\\s+(?:\\d+/\\d+|[${VULGAR_FRACTIONS}]))`,
  "u"
);

/** An edited line's text back into amount, unit and name; what the text doesn't say stays the
 * line's, except that a name of its own makes it a full line ("2 eggs" has no unit). */
export function editedIngredientOf(
  value: string,
  fallback: GroceryIngredient,
  units: UnitsMap
): EditedIngredient {
  if (ZERO_AMOUNT.test(value)) {
    return {
      ...editedIngredientOf(value.replace(ZERO_AMOUNT, "1"), fallback, units),
      amount: null,
    };
  }

  const kept = { amount: fallback.amount ?? null, unit: fallback.unit ?? null };
  const edited = { unit: kept.unit, name: fallback.ingredientName };
  const measure = parseEditedGroceryLine(`${value} ${STAND_IN_FOOD}`, edited, units);

  if (measure?.name === STAND_IN_FOOD) {
    const vague = measure.unit != null && VAGUE_UNITS.has(measure.unit);
    // An amount typed alone is read in the row's unit: "1,000" on a gram row is a thousand.
    const thousand = measure.unit
      ? null
      : thousandOf(value.trim(), storedUnit(kept.unit, units), false);

    return {
      amount: thousand ?? measure.amount ?? (vague ? null : kept.amount),
      unit: measure.unit ?? kept.unit,
      name: fallback.ingredientName,
    };
  }

  const line = parseEditedGroceryLine(value, edited, units);
  const name = line?.name.trim() || fallback.ingredientName;

  if (line?.amount != null || (line?.unit && VAGUE_UNITS.has(line.unit))) {
    return { amount: line.amount, unit: line.unit ?? null, name };
  }

  // No amount: the line's amount stays, measured as it was unless the text names a unit.
  return { amount: kept.amount, unit: line?.unit ?? kept.unit, name };
}

/** A line as the text field starts from: amount, the unit as `formatUnit` shows it, and name. */
export function formatEditableIngredient(
  line: { amount: number | null; unit: string | null; name: string | null },
  formatUnit: (unit: string, amount: number | null) => string
) {
  return [line.amount, line.unit && formatUnit(line.unit, line.amount), line.name]
    .filter(Boolean)
    .join(" ");
}

/** Whether a line's field holds an edit: opened and left as it was, the line stays as it is. */
export function isLineEdited(draft: string | null, startText: string): draft is string {
  return draft !== null && draft.trim() !== startText.trim();
}

/** Where a pasted or typed text breaks into lines. */
export const LINE_BREAKS = /[\r\n\u2028\u2029]+/;

/** A checkbox a pasted list's line opens with: "[ ]", "[x]", "☐", "✔️". */
const CHECKBOX = /^(?:\[[ xX✓✔]?\]|[☐☑☒✓✔✅⬜]\uFE0F?)\s*/u;

/** A numbered list's marker ("1.", "2)"), never the start of an amount ("1.5 kg"). */
const NUMBERED = /^(\d+)[.)](?:\s+|$)/;

/** A comma piece that only says how a food comes ("finely diced"), never a food of its own. */
function isPreparation(piece: string, rules: SpellingRules): boolean {
  const words = ingredientAliasFold(piece).split(" ");

  return (
    words.some((word) => rules.preparation.has(word)) &&
    words.every(
      (word) =>
        rules.preparation.has(word) || rules.qualifiers.has(word) || rules.joiningWords.has(word)
    )
  );
}

/** The groceries a typed or pasted text names: each line's, its commas read as the Pantry's field
 * reads them, without blank lines, bullets, numbering and checkboxes. More than one makes it a list. */
export function readGroceryList(
  text: string,
  kept: readonly HeldFood[],
  rules: SpellingRules
): string[] {
  const unmarked = (line: string) => line.replace(CHECKBOX, "");
  const lines = withoutListMarkers(text.split(LINE_BREAKS)).filter(Boolean).map(unmarked);
  const numbers = lines.flatMap((line) => NUMBERED.exec(line)?.[1] ?? []).map(Number);
  // Numbers are a list's numbering only where two or more count 1, 2, 3; else they stay as typed.
  const numbered = numbers.length > 1 && numbers.every((number, at) => number === at + 1);

  return lines.flatMap((marked) => {
    // A checkbox may follow the number too.
    const line = (numbered ? unmarked(marked.replace(NUMBERED, "")) : marked)
      // Trailing commas; the lookbehind keeps the search linear.
      .replace(/(?<![\s,])[\s,]+$/, "")
      .trim();

    if (!line) return [];
    const foods: string[] = [];

    for (const food of readTypedFoods(line, kept, rules).foods) {
      // The Pantry drops a preparation; a grocery keeps it with the food before it.
      if (foods.length > 0 && isPreparation(food, rules)) foods.push(`${foods.pop()}, ${food}`);
      else foods.push(food);
    }

    return foods.length > 1 ? foods : [line];
  });
}
