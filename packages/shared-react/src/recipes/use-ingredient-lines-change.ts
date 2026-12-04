import { useEffect, useRef } from "react";

import type { MeasurementSystem } from "@norish/shared/contracts";

import type { ParsedIngredient } from "./recipe-editor";
import type { IngredientRow } from "./recipe-editor-rows";
import { useUnitsQuery } from "../config";
import { ingredientRowsToLines } from "./recipe-editor-rows";

/** Hands an editor's rows on as lines; rows typed while the units load are parsed again once
 * they have, so no typed row is kept or detected without the map. */
export function useIngredientLinesChange(
  systemUsed: MeasurementSystem,
  onChange: (lines: ParsedIngredient[]) => void
) {
  const { units, isLoading } = useUnitsQuery();
  const unparsedRef = useRef<IngredientRow[] | null>(null);
  const emit = (rows: IngredientRow[]) => {
    const typed = rows.some((row) => row.text.trim() && row.text !== row.seed?.text);

    unparsedRef.current = isLoading && typed ? rows : null;
    onChange(ingredientRowsToLines(rows, units, systemUsed));
  };

  useEffect(() => {
    if (!isLoading && unparsedRef.current) emit(unparsedRef.current);
  });

  return { units, emit };
}
