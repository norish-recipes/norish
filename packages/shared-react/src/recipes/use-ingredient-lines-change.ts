import { useEffect, useRef, useState } from "react";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { MeasurementSystem } from "@norish/shared/contracts";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";

import type { ParsedIngredient } from "./recipe-editor";
import type { IngredientRow, LineMoves } from "./recipe-editor-rows";
import { useUnitsQuery } from "../config";
import {
  ingredientRowsToLines,
  lineMoves,
  parseIngredientRow,
  rowsLanguage,
  seedIngredientRows,
} from "./recipe-editor-rows";
import { useAmountDisplayPreference } from "./use-amount-display-preference";
import { useUnitFormatter } from "./use-unit-formatter";

type Editor = {
  rows: IngredientRow[];
  units: UnitsMap;
  systemUsed: MeasurementSystem;
  locale: string;
  onChange: (lines: ParsedIngredient[]) => void;
};

const parseRows = ({ rows, units, systemUsed, locale, onChange }: Editor) =>
  onChange(ingredientRowsToLines(rows, units, systemUsed, locale));

/** Hands an editor's rows on as lines, re-parsing typed rows when the units map arrives or
 * changes; the rows vote for their language, else the reader's `locale`. */
export function useIngredientLinesChange(
  rows: IngredientRow[],
  systemUsed: MeasurementSystem,
  locale: string,
  onChange: (lines: ParsedIngredient[]) => void
) {
  const { units } = useUnitsQuery();
  const latestRef = useRef<Editor>({ rows, units, systemUsed, locale, onChange });

  useEffect(() => {
    latestRef.current = { rows, units, systemUsed, locale, onChange };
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
  const emit = (next: IngredientRow[]) =>
    parseRows({ rows: next, units, systemUsed, locale, onChange });

  return { units, emit };
}

/** The recipe editor's ingredient rows: seeded once from the lines (in the reader's units and
 * amount display), committed with their moves and handed on as lines, and the food each names. */
export function useIngredientRows({
  ingredients,
  systemUsed,
  locale,
  onChange,
  onLinesMoved,
}: {
  ingredients: ParsedIngredient[];
  systemUsed: MeasurementSystem;
  locale: string;
  onChange: (lines: ParsedIngredient[]) => void;
  /** Lines were reordered or removed, so the steps' references can follow them. */
  onLinesMoved?: (moves: LineMoves) => void;
}) {
  const { mode } = useAmountDisplayPreference();
  const { formatUnitOnly } = useUnitFormatter(locale);
  const [rows, setRows] = useState(() => seedIngredientRows(ingredients, formatUnitOnly, mode));
  const { units, emit } = useIngredientLinesChange(rows, systemUsed, locale, onChange);
  const [seededLength, setSeededLength] = useState(ingredients.length);

  // Seeds once when an edit's lines arrive; a later change must not overwrite what is typed.
  if (ingredients.length !== seededLength) {
    setSeededLength(ingredients.length);
    if (ingredients.length > 0 && rows.length === 1 && rows[0]?.text === "") {
      setRows(seedIngredientRows(ingredients, formatUnitOnly, mode));
    }
  }

  /** Takes `next` as the rows, reporting where moved or removed lines went. */
  const commit = (next: IngredientRow[]) => {
    const moves = lineMoves(rows, next);

    setRows(next);
    if (moves) onLinesMoved?.(moves);
    emit(next);
  };

  // The food each row names, read as Save will read it; none for a heading.
  const language = rowsLanguage(rows, units, locale);
  const foodNames = rows.map((row, index) => {
    const name = parseIngredientRow(row, index, units, systemUsed, language)?.ingredientName ?? "";

    return namesNoFood(name) ? "" : name;
  });

  return { rows, setRows, commit, foodNames };
}
