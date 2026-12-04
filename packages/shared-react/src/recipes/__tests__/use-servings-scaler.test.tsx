/**
 * The scaler hands back amounts as numbers, at the original servings as well
 * as scaled: the groceries panel formats them with toFixed, and a string
 * amount like "0.5" crashed it.
 */

import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { ScaledIngredient } from "../use-servings-scaler";
import { renderHookWithClient } from "../../../__tests__/hooks/render-hook";
import { useServingsScaler } from "../use-servings-scaler";

type Line = { id: string; amount: number | string | null; amountMax?: number | null };

function scale(lines: Line[], original: number, initial: number) {
  let result: ScaledIngredient<Line>[] = [];
  const { unmount } = renderHookWithClient(new QueryClient(), () => {
    result = useServingsScaler(lines, original, initial).scaledIngredients;
  });

  unmount();

  return result.map((line) => line.amount);
}

describe("useServingsScaler", () => {
  const lines: Line[] = [
    { id: "a", amount: 0.5 },
    { id: "b", amount: "1.5" },
    { id: "c", amount: null },
  ];

  it("keeps amounts as numbers at the original servings", () => {
    expect(scale(lines, 2, 2)).toEqual([0.5, 1.5, null]);
  });

  it("scales amounts as numbers", () => {
    expect(scale(lines, 3, 2)).toEqual([0.3333, 1, null]);
  });

  it("takes a range's upper amount, and a line without one as before", () => {
    const ranged: Line[] = [
      { id: "a", amount: 1, amountMax: 2 },
      { id: "b", amount: 3, amountMax: null },
      { id: "c", amount: 4 },
    ];

    expect(scale(ranged, 2, 2)).toEqual([2, 3, 4]);
    expect(scale(ranged, 2, 4)).toEqual([4, 6, 8]);
  });
});
