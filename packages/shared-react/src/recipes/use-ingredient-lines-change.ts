import { useEffect, useRef } from "react";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { MeasurementSystem } from "@norish/shared/contracts";

import type { ParsedIngredient } from "./recipe-editor";
import type { IngredientRow } from "./recipe-editor-rows";
import { useUnitsQuery } from "../config";
import { ingredientRowsToLines } from "./recipe-editor-rows";

const PARSE_DELAY_MS = 300;

type Editor = {
  rows: IngredientRow[];
  units: UnitsMap;
  systemUsed: MeasurementSystem;
  onChange: (lines: ParsedIngredient[]) => void;
};

const parseRows = ({ rows, units, systemUsed, onChange }: Editor) =>
  onChange(ingredientRowsToLines(rows, units, systemUsed));

/** Hands an editor's rows on as lines. A delayed parse reads the rows and units current when it
 * runs, and once the units map has data the typed rows are parsed again with it. */
export function useIngredientLinesChange(
  rows: IngredientRow[],
  systemUsed: MeasurementSystem,
  onChange: (lines: ParsedIngredient[]) => void
) {
  const { units } = useUnitsQuery();
  const hasUnits = Object.keys(units).length > 0;
  const latestRef = useRef<Editor>({ rows, units, systemUsed, onChange });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  useEffect(() => {
    latestRef.current = { rows, units, systemUsed, onChange };
  });

  useEffect(() => {
    const editor = latestRef.current;

    if (!hasUnits || !editor.rows.some((row) => row.text.trim() && row.text !== row.seed?.text)) {
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    parseRows(editor);
  }, [hasUnits]);

  /** Parses `next` now, dropping any pending delayed parse. */
  const emit = (next: IngredientRow[]) => {
    cancel();
    parseRows({ rows: next, units, systemUsed, onChange });
  };
  /** Parses the editor's rows once typing pauses, as they stand then. */
  const emitLater = () => {
    cancel();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      parseRows(latestRef.current);
    }, PARSE_DELAY_MS);
  };

  return { units, emit, emitLater };
}
