import type { StepIngredientRefLike } from "@norish/shared/lib/step-ingredients";
import { headingText } from "@norish/shared/lib/heading-line";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { deriveStepIngredientAmount } from "@norish/shared/lib/step-ingredients";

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

/** Whether a row of either list titles the rows under it. */
export const isHeadingRow = (row: { kind: string }) => row.kind === "heading";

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

/** The key a line's tick is kept under in the full list. */
export const lineTick = (index: number) => `line:${index}`;

/** Step `current`'s lines in the list's order, keeping their indexes, each at the step's share of
 * its amount. A line the step uses whole and alone keeps the list's tick; else the tick is the step's. */
export function stepIngredientRows<
  T extends Ingredient & { amount: number | null; amountMax?: number | null },
>(
  rows: IngredientRow<T>[],
  steps: readonly { stepIngredients: readonly StepIngredientRefLike[] }[],
  current: number
) {
  const refs = steps[current]?.stepIngredients ?? [];
  const users = (order: number) =>
    steps.filter((step) => step.stepIngredients.some((ref) => ref.ingredientOrder === order))
      .length;

  return rows.flatMap((row) => {
    const ref =
      row.kind === "line" ? refs.find((use) => use.ingredientOrder === row.line.order) : undefined;

    if (row.kind !== "line" || !ref) return [];
    const own = ref.share === 1 && users(row.line.order) === 1;

    return [
      {
        ...row,
        line: {
          ...row.line,
          amount: deriveStepIngredientAmount(row.line.amount, ref.share),
          amountMax: null,
        },
        tick: own ? lineTick(row.index) : `step:${current}:${row.index}`,
      },
    ];
  });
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
