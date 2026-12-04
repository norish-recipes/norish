import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";

import type { ParsedIngredient } from "../recipe-editor";
import type { IngredientRow } from "../recipe-editor-rows";
import { seedIngredientRows, typeIngredientRow } from "../recipe-editor-rows";
import { useIngredientLinesChange } from "../use-ingredient-lines-change";

const query = vi.hoisted(() => ({ now: { units: {} as UnitsMap, isLoading: true } }));

vi.mock("../../config", () => ({ useUnitsQuery: () => query.now }));

const typed = (text: string) =>
  typeIngredientRow(
    seedIngredientRows([], (unit) => unit ?? ""),
    0,
    text
  );

function setup(rows: IngredientRow[]) {
  const onChange = vi.fn<(lines: ParsedIngredient[]) => void>();
  const hook = renderHook(
    ({ rows }: { rows: IngredientRow[] }) => useIngredientLinesChange(rows, "metric", onChange),
    { initialProps: { rows } }
  );

  return { onChange, ...hook };
}

describe("useIngredientLinesChange", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("parses a row typed while the units load again once they have, once", () => {
    query.now = { units: {}, isLoading: true };
    const rows = typed("2 Tassen Mehl");
    const { result, rerender, onChange } = setup(rows);

    act(() => result.current.emit(rows));
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ unit: null, ingredientName: "Tassen Mehl" }),
    ]);

    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender({ rows });
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ amount: 2, unit: "cup", ingredientName: "Mehl" }),
    ]);

    const calls = onChange.mock.calls.length;

    rerender({ rows });
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it("parses again when the first fetch paused or failed, which is not loading", () => {
    query.now = { units: {}, isLoading: false };
    const rows = typed("2 Tassen Mehl");
    const { result, rerender, onChange } = setup(rows);

    act(() => result.current.emit(rows));
    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender({ rows });
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ unit: "cup" })]);
  });

  it("parses the editor's current rows when the map arrives, not the last emitted ones", () => {
    query.now = { units: {}, isLoading: false };
    const older = typed("2 Tassen Mehl");
    const newer = typed("3 Tassen Zucker");
    const { result, rerender, onChange } = setup(older);

    act(() => result.current.emit(older));
    rerender({ rows: newer });
    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender({ rows: newer });
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ amount: 3, unit: "cup", ingredientName: "Zucker" }),
    ]);
  });

  it("runs a delayed parse with the rows and map current when it fires", () => {
    vi.useFakeTimers();
    query.now = { units: {}, isLoading: true };
    const older = typed("2 Tassen Mehl");
    const newer = typed("3 Tassen Zucker");
    const { result, rerender, onChange } = setup(older);

    act(() => result.current.emitLater());
    rerender({ rows: newer });
    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender({ rows: newer });
    act(() => vi.advanceTimersByTime(300));
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ amount: 3, unit: "cup", ingredientName: "Zucker" }),
    ]);
  });

  it("drops a pending delayed parse once the rows are parsed now", () => {
    vi.useFakeTimers();
    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    const rows = typed("2 cups flour");
    const { result, rerender, onChange } = setup(seedIngredientRows([], (unit) => unit ?? ""));

    rerender({ rows });
    act(() => result.current.emitLater());
    act(() => result.current.emit(rows));
    act(() => vi.advanceTimersByTime(300));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("leaves rows nobody typed as they were", () => {
    query.now = { units: {}, isLoading: true };
    const rows = seedIngredientRows([], (unit) => unit ?? "");
    const { result, rerender, onChange } = setup(rows);

    act(() => result.current.emit(rows));
    query.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender({ rows });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
