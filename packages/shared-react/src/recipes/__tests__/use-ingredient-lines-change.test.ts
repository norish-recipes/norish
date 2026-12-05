import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import * as ingredientLine from "@norish/shared/lib/ingredient-line";

import type { ParsedIngredient } from "../recipe-editor";
import type { IngredientRow } from "../recipe-editor-rows";
import {
  createIngredientRow,
  ingredientRowsToLines,
  seedIngredientRows,
  typeIngredientRow,
} from "../recipe-editor-rows";
import { useIngredientLinesChange } from "../use-ingredient-lines-change";

const query = vi.hoisted(() => ({ now: { units: {} as UnitsMap, isLoading: true } }));

vi.mock("../../config", () => ({ useUnitsQuery: () => query.now }));
vi.mock("@norish/shared/lib/ingredient-line", async (importOriginal) => {
  const original = await importOriginal<typeof import("@norish/shared/lib/ingredient-line")>();

  return { ...original, parseIngredientLine: vi.fn(original.parseIngredientLine) };
});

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

  it("leaves rows nobody typed as they were", () => {
    const defaultMap = defaultUnits as UnitsMap;
    const clove = defaultMap.clove!;
    const adminMap: UnitsMap = {
      ...defaultMap,
      clove: { ...clove, alternates: [...(clove.alternates ?? []), "c"] },
    };
    const seeded: ParsedIngredient = {
      id: "line-1",
      ingredientName: "garlic",
      amount: 1,
      unit: "c",
      order: 0,
      systemUsed: "metric",
    };

    query.now = { units: {}, isLoading: true };
    const rows = seedIngredientRows([seeded], (unit) => unit ?? "");
    const { result, rerender, onChange } = setup(rows);

    act(() => result.current.emit(rows));
    query.now = { units: defaultMap, isLoading: false };
    rerender({ rows });
    query.now = { units: adminMap, isLoading: false };
    rerender({ rows });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith([seeded]);
  });

  it("re-parses typed rows when the units map changes, keeping untouched rows and silent on same-map re-renders", () => {
    const defaultMap = defaultUnits as UnitsMap;
    const clove = defaultMap.clove!;
    const adminMap: UnitsMap = {
      ...defaultMap,
      clove: { ...clove, alternates: [...(clove.alternates ?? []), "c"] },
    };
    const seeded: ParsedIngredient = {
      id: "line-1",
      ingredientName: "garlic",
      amount: 1,
      unit: "c",
      order: 0,
      systemUsed: "metric",
    };

    query.now = { units: defaultMap, isLoading: false };
    const initialRows = seedIngredientRows([seeded], (unit) => unit ?? "");
    const { result, rerender, onChange } = setup(initialRows);

    expect(onChange).not.toHaveBeenCalled();

    const rows = typeIngredientRow(initialRows, 1, "1 c. garlic");

    rerender({ rows });
    act(() => result.current.emit(rows));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith([
      seeded,
      expect.objectContaining({ amount: 1, unit: "cup", ingredientName: "garlic" }),
    ]);

    rerender({ rows });
    expect(onChange).toHaveBeenCalledTimes(1);

    query.now = { units: adminMap, isLoading: false };
    rerender({ rows });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith([
      seeded,
      expect.objectContaining({ amount: 1, unit: "clove", ingredientName: "garlic" }),
    ]);
  });

  it("parses only the changed row when one of 60 typed rows is edited", () => {
    const units = { ...(defaultUnits as UnitsMap) };
    const initial = [
      ...Array.from({ length: 60 }, (_, i) => createIngredientRow(`${i + 1} g ingredient ${i}`)),
      createIngredientRow(""),
    ];

    query.now = { units, isLoading: false };
    const { result, onChange } = setup(initial);

    act(() => result.current.emit(initial));

    const parseMock = vi.mocked(ingredientLine.parseIngredientLine);

    parseMock.mockClear();
    const updated = typeIngredientRow(initial, 17, "250 ml heavy cream");

    act(() => result.current.emit(updated));
    expect(parseMock).toHaveBeenCalledTimes(1);
    expect(parseMock).toHaveBeenCalledWith("250 ml heavy cream", units, undefined);

    const emitted = onChange.mock.lastCall?.[0];
    const fullParse = ingredientRowsToLines(updated, { ...units }, "metric");

    expect(emitted).toEqual(fullParse);
  });

  it("reads typed rows with the typed rows' decimal mark, never the seeded rows'", () => {
    const units = defaultUnits as UnitsMap;
    const seeded: ParsedIngredient = {
      id: "line-1",
      ingredientName: "Milch",
      amount: 0.25,
      unit: "liter",
      order: 0,
      systemUsed: "metric",
    };

    query.now = { units, isLoading: false };
    const seededRows = seedIngredientRows([seeded], (unit) => unit ?? "");
    const { result, onChange } = setup(seededRows);
    const flour = typeIngredientRow(seededRows, 1, "1.000 g Mehl");

    // The seeded "0.25 liter Milch" shows a dot, but the editor wrote it.
    act(() => result.current.emit(flour));
    expect(onChange.mock.lastCall?.[0][1]).toMatchObject({ amount: 1, unit: "gram" });

    // A typed comma decimal reads the row typed before it again, as one paste would.
    act(() => result.current.emit(typeIngredientRow(flour, 2, "0,5 l Wasser")));
    expect(onChange.mock.lastCall?.[0]).toEqual([
      seeded,
      expect.objectContaining({ amount: 1000, unit: "gram", ingredientName: "Mehl" }),
      expect.objectContaining({ amount: 0.5, unit: "liter", ingredientName: "Wasser" }),
    ]);
  });
});
