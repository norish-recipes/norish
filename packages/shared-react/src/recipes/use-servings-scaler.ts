"use client";

import { useState } from "react";

import { formatAmountAsDecimal } from "@norish/shared/lib/format-amount";

import { scaleIngredients } from "./scale-ingredients";
import { MIN_SERVINGS, servingsDown, servingsUp } from "./servings";

type IngredientWithAmount = { amount?: number | string | null; amountMax?: number | null };

/** The ingredient at the chosen servings, its amount always a number: a range's upper one. */
export type ScaledIngredient<T extends IngredientWithAmount> = Omit<T, "amount" | "amountMax"> & {
  amount: number | null;
};

type ServingsScalerResult<T extends IngredientWithAmount> = {
  servings: number;
  scaledIngredients: ScaledIngredient<T>[];
  setServings: (servings: number) => void;
  incrementServings: () => void;
  decrementServings: () => void;
  resetToOriginal: () => void;
};

/** The ingredients at `servings`, amounts as numbers even unscaled: the groceries panels format them
 * with toFixed. A range buys its upper amount, so there is enough. */
export function scaledToBuy<T extends IngredientWithAmount>(
  ingredients: T[],
  originalServings: number,
  servings: number
): ScaledIngredient<T>[] {
  const lines = ingredients.map(({ amountMax, amount, ...ing }): ScaledIngredient<T> => {
    const bought = amountMax ?? amount;
    const base = bought === null || bought === undefined ? NaN : Number(bought);

    return { ...ing, amount: Number.isFinite(base) ? base : null };
  });

  return scaleIngredients(lines, originalServings, servings);
}

export function useServingsScaler<T extends IngredientWithAmount>(
  ingredients: T[],
  originalServings: number,
  initialServings?: number
): ServingsScalerResult<T> {
  const [servings, setServings] = useState<number>(
    Math.max(MIN_SERVINGS, initialServings ?? originalServings)
  );

  const scaledIngredients = scaledToBuy(ingredients, originalServings, servings);

  return {
    servings,
    scaledIngredients,
    setServings: (newServings) => setServings(Math.max(MIN_SERVINGS, newServings)),
    incrementServings: () => setServings(servingsUp),
    decrementServings: () => setServings(servingsDown),
    resetToOriginal: () => setServings(Math.max(MIN_SERVINGS, originalServings)),
  };
}

export function formatServings(n: number): string {
  return formatAmountAsDecimal(n);
}
