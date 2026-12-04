import { useEffect, useRef } from "react";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { MeasurementSystem } from "@norish/shared/contracts";

import type { ParsedIngredient } from "./recipe-editor";
import type { IngredientRow } from "./recipe-editor-rows";
import { useUnitsQuery } from "../config";
import { ingredientRowsToLines } from "./recipe-editor-rows";

type Editor = {
  rows: IngredientRow[];
  units: UnitsMap;
  systemUsed: MeasurementSystem;
  onChange: (lines: ParsedIngredient[]) => void;
};

const parseRows = ({ rows, units, systemUsed, onChange }: Editor) =>
  onChange(ingredientRowsToLines(rows, units, systemUsed));

/** Hands an editor's rows on as lines, re-parsing typed rows when the units map arrives or
 * changes. */
export function useIngredientLinesChange(
  rows: IngredientRow[],
  systemUsed: MeasurementSystem,
  onChange: (lines: ParsedIngredient[]) => void
) {
  const { units } = useUnitsQuery();
  const latestRef = useRef<Editor>({ rows, units, systemUsed, onChange });

  useEffect(() => {
    latestRef.current = { rows, units, systemUsed, onChange };
  });

  useEffect(() => {
    const editor = latestRef.current;

    if (
      Object.keys(units).length === 0 ||
      !editor.rows.some((row) => row.text.trim() && row.text !== row.seed?.text)
    ) {
      return;
    }
    parseRows(editor);
  }, [units]);

  /** Parses `next` now with the current units map. */
  const emit = (next: IngredientRow[]) => parseRows({ rows: next, units, systemUsed, onChange });

  return { units, emit };
}
