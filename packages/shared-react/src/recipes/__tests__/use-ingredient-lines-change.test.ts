import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";

import type { ParsedIngredient } from "../recipe-editor";
import { seedIngredientRows, typeIngredientRow } from "../recipe-editor-rows";
import { useIngredientLinesChange } from "../use-ingredient-lines-change";

const query = vi.hoisted(() => ({ now: { units: {} as UnitsMap, isLoading: true } }));

vi.mock("../../config", () => ({ useUnitsQuery: () => query.now }));

describe("useIngredientLinesChange", () => {
  it("parses a row typed while the units load again once they have", () => {
    query.now = { units: {}, isLoading: true };
    const onChange = vi.fn<(lines: ParsedIngredient[]) => void>();
    const { result, rerender } = renderHook(() => useIngredientLinesChange("metric", onChange));
    const rows = typeIngredientRow(
      seedIngredientRows([], (unit) => unit ?? ""),
      0,
      "2 Tassen Mehl"
    );

    act(() => result.current.emit(rows));
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ unit: null, ingredientName: "Tassen Mehl" }),
    ]);

    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender();
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ amount: 2, unit: "cup", ingredientName: "Mehl" }),
    ]);

    const calls = onChange.mock.calls.length;

    rerender();
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it("leaves rows nobody typed as they were", () => {
    query.now = { units: {}, isLoading: true };
    const onChange = vi.fn<(lines: ParsedIngredient[]) => void>();
    const { result, rerender } = renderHook(() => useIngredientLinesChange("metric", onChange));

    act(() => result.current.emit(seedIngredientRows([], (unit) => unit ?? "")));
    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
