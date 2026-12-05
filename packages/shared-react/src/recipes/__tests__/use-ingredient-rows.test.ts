import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";

import type { ParsedIngredient } from "../recipe-editor";
import { typeIngredientRow } from "../recipe-editor-rows";
import { useIngredientRows } from "../use-ingredient-lines-change";

const held = vi.hoisted(() => ({ units: {} as UnitsMap, amountDisplay: "fraction" }));

vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units: held.units }) }));
vi.mock("../../reader", () => ({
  useDevicePreference: (key: string) => [
    key === "amountDisplay" ? held.amountDisplay : "written",
    () => undefined,
  ],
}));

const milk: ParsedIngredient = {
  ingredientName: "Milch",
  amount: 1.5,
  amountMax: 2,
  unit: "cup",
  order: 0,
  systemUsed: "metric",
};

function setup(ingredients: ParsedIngredient[]) {
  const onChange = vi.fn<(lines: ParsedIngredient[]) => void>();
  const onLinesMoved = vi.fn();
  const hook = renderHook(
    ({ ingredients }: { ingredients: ParsedIngredient[] }) =>
      useIngredientRows({
        ingredients,
        systemUsed: "metric",
        locale: "en",
        onChange,
        onLinesMoved,
      }),
    { initialProps: { ingredients } }
  );

  return { onChange, onLinesMoved, ...hook };
}

describe("useIngredientRows", () => {
  it("seeds the lines in the reader's units and amount display, and emits nothing", () => {
    held.units = defaultUnits as UnitsMap;
    const { result, onChange, rerender } = setup([milk]);

    expect(result.current.rows.map((row) => row.text)).toEqual(["1 ½ – 2 cups Milch", ""]);
    rerender({ ingredients: [milk] });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("seeds once when an edit's lines arrive late, and never over typed text", () => {
    held.units = defaultUnits as UnitsMap;
    const { result, rerender } = setup([]);

    rerender({ ingredients: [milk] });
    expect(result.current.rows[0]?.text).toBe("1 ½ – 2 cups Milch");

    act(() => result.current.commit(typeIngredientRow(result.current.rows, 0, "2 EL Öl")));
    rerender({ ingredients: [milk, { ...milk, order: 1 }] });
    expect(result.current.rows[0]?.text).toBe("2 EL Öl");
  });

  it("names each row's food, none for a heading, and reports a removed line", () => {
    held.units = defaultUnits as UnitsMap;
    const heading = {
      ...milk,
      ingredientName: "# Sauce",
      amount: null,
      amountMax: null,
      unit: null,
    };
    const { result, onChange, onLinesMoved } = setup([heading, { ...milk, order: 1 }]);

    expect(result.current.foodNames).toEqual(["", "Milch", ""]);

    act(() => result.current.commit(result.current.rows.slice(1)));
    expect(onLinesMoved).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ ingredientName: "Milch", amount: 1.5, amountMax: 2, unit: "cup" }),
    ]);
  });
});
