import type { StepIngredientRefLike } from "@norish/shared/lib/step-ingredients";
import { headingText } from "@norish/shared/lib/heading-line";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";

type Ingredient = {
  ingredientName: string;
  ingredientId?: string | null;
  systemUsed: string;
  order: number;
};
type Step = { step: string; systemUsed: string; order: number };

export type IngredientRow<T extends Ingredient> =
  | { kind: "heading"; key: number; text: string; foodId?: undefined }
  | { kind: "line"; key: number; index: number; line: T; foodId: string | null };

/** The recipe's lines in its own measurement system, in order; headings carry no index. A line's
 * `foodId` is the Ingredient its icon shows, none where the text names no food. */
export function ingredientRows<T extends Ingredient>(
  ingredients: readonly T[],
  systemUsed: string
): IngredientRow<T>[] {
  let index = 0;

  return ingredients
    .filter((line) => line.systemUsed === systemUsed)
    .sort((a, b) => a.order - b.order)
    .map((line) => {
      const heading = headingText(line.ingredientName);

      return heading === null
        ? {
            kind: "line",
            key: line.order,
            index: index++,
            line,
            foodId: namesNoFood(line.ingredientName) ? null : (line.ingredientId ?? null),
          }
        : { kind: "heading", key: line.order, text: heading };
    });
}

/** The lines a step uses, in the list's order and keeping their indexes; headings left out. */
export function stepIngredientRows<T extends Ingredient>(
  rows: IngredientRow<T>[],
  refs: readonly StepIngredientRefLike[]
) {
  const used = new Set(refs.map((ref) => ref.ingredientOrder));

  return rows.filter((row) => row.kind === "line" && used.has(row.line.order));
}

export type StepRow<T extends Step> =
  | { kind: "heading"; key: number; text: string }
  | { kind: "step"; key: number; number: number; step: T };

/** The steps in the recipe's measurement system, numbered with headings taking no number. */
export function stepRows<T extends Step>(steps: readonly T[], systemUsed: string): StepRow<T>[] {
  let number = 0;

  return steps
    .filter((step) => step.systemUsed === systemUsed)
    .sort((a, b) => a.order - b.order)
    .map((step) => {
      const heading = headingText(step.step);

      return heading === null
        ? { kind: "step", key: step.order, number: ++number, step }
        : { kind: "heading", key: step.order, text: heading };
    });
}
