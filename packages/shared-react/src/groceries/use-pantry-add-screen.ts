import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { FoundFood, PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { barcodeSightings } from "@norish/shared/lib/barcode";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { pantryEntryEdit, pantryStock } from "@norish/shared/lib/pantry";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PickedFood, ToAddFood } from "./types";
import type { ToAddRow } from "./use-pantry-to-add";
import { currentHousehold } from "../offline/household";
import { draftHere, markHousehold } from "../offline/optimistic-updates";
import { foodIcons } from "./food-icons";
import { usePantryField } from "./use-pantry-field";
import { usePantrySuggestions } from "./use-pantry-suggestions";
import { usePantryToAdd } from "./use-pantry-to-add";

/** A food at its amount, unit and date step: one to put on the list, or the row it already is.
 * It belongs to the household it opened in. */
export interface PantryAddStep extends HouseholdMark {
  food: ToAddFood;
  initial: PantryStock;
  /** The row and what it held as the step opened, which Done's changes are told against. */
  row?: { key: string; held: PantryStock };
  /** Its food or stock came from the typed text, which Done then empties. */
  typed?: boolean;
  /** The Ingredient whose icon it shows, as its row does. */
  iconId: string | null;
}

/** A scanned code's step: the held scan's, or a scanned row's. Its food is null while the code is
 * looked up (`looking`) or asks for one; `size` is one pack's as the code gave it. */
export interface PantryScanStep extends Omit<PantryAddStep, "food" | "row"> {
  food: ToAddFood | null;
  row: { key: string; held: PantryStock };
  scan: {
    code: string;
    held: boolean;
    looking: boolean;
    size: { amount: number; unit: string | null } | null;
  };
}

/** A scanned code's part of a step, null for a step of a food added by name. */
export const scanOf = (step: PantryAddStep | PantryScanStep) => ("scan" in step ? step.scan : null);

const pickedId = (food: ToAddFood) => (typeof food === "string" ? null : food.ingredientId);

/** Whether Done keeps the row's food: the same picked food, or a name with the same text. */
const sameChoice = (a: ToAddFood, b: ToAddFood | null) =>
  typeof a === "string" || typeof b === "string" || b === null
    ? a === b
    : a.ingredientId === b.ingredientId;

/** A scan's result, to be said once to a screen reader: its food's name, or null where it asks
 * which food it is. A second pack of a row is a result of its own. */
export interface PantryScanResult {
  key: string;
  name: string | null;
}

/** A food the Add screen opens with: at its entry step, or already on its list. It belongs to the
 * household it was asked in. */
export interface PantryAddStart extends HouseholdMark {
  food: PickedFood;
  step: boolean;
}

/** The Add screen of both apps: the Pantry's field over the "to add" list, and what a tile, the
 * entry step and Add do with them. */
export function usePantryAddScreen(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules,
  asked: PantryAddStart | null = null
) {
  const queryClient = useQueryClient();
  const here = <T extends HouseholdMark>(draft: T | null) =>
    draftHere(currentHousehold(queryClient), draft);
  // A start asked in another household opens nothing.
  const [start] = useState(() => here(asked));
  const field = usePantryField(items, locale, rules);
  const list = usePantryToAdd(locale, rules, start && !start.step ? start.food : null);
  const { suggestions } = usePantrySuggestions(items);
  // The foods this device knows: a row named after one shows its icon.
  const iconOf = foodIcons(
    [
      ...items.flatMap(({ ingredientId, name, localeNames }): PickedFood[] =>
        ingredientId ? [{ ingredientId, name, localeNames }] : []
      ),
      ...suggestions,
    ],
    rules
  );
  // A pack in view counts once while the screen is open, the scanner closed and reopened. What was
  // seen and said belongs to the household, as the list does: a switch starts both again.
  const fresh = () => ({
    ...markHousehold(queryClient),
    sightings: barcodeSightings(),
    said: [] as PantryScanResult[],
  });
  const [kept, setKept] = useState(fresh);
  const scans = here(kept) ?? fresh();
  const { sightings, said } = scans;
  const scannedRows = [...list.rows, ...(list.held ? [list.held] : [])].filter(
    (row) => row.code !== null
  );
  const results = scannedRows.flatMap((row): PantryScanResult[] =>
    row.status === "looking"
      ? []
      : [
          {
            key: `${row.key}:${row.scans}`,
            name: row.status === "food" ? foodDisplayName(row.food, locale) : null,
          },
        ]
  );
  const unsaid = results.filter((result) => !said.some((one) => one.key === result.key));

  if (scans !== kept || unsaid.length > 0) setKept({ ...scans, said: [...said, ...unsaid] });
  // A food picked while a text is typed takes the text's amount, unit and date.
  const typedStock = () => pantryStock(field.draft.trim() === "" ? {} : field);
  const put = (food: ToAddFood, stock: PantryStock) => {
    const added = list.add(food, stock) !== null;

    if (added) field.clear();

    return added;
  };
  const canAdd = list.canSave || field.canAdd;
  // A tile drawn for a household since left does nothing.
  const drawnHere = () => here(list) !== null;
  /** A scan's step by its row's key; null where the row went (removed, or a household switch),
   * and the screen goes back. */
  const scanStep = (key: string): PantryScanStep | null => {
    const row = scannedRows.find((one) => one.key === key);

    if (row?.code == null) return null;

    return {
      ...markHousehold(queryClient),
      food: row.status === "food" ? row.food : null,
      iconId: row.status === "food" ? iconOf(row.food) : null,
      initial: pantryStock(row),
      row: { key, held: pantryStock(row) },
      scan: {
        code: row.code,
        held: row === list.held,
        looking: row.status === "looking",
        size: row.typed ? null : row.size,
      },
    };
  };
  const rowStep = (row: Extract<ToAddRow, { status: "food" }>): PantryAddStep => ({
    ...markHousehold(queryClient),
    food: row.food,
    iconId: iconOf(row.food),
    initial: pantryStock(row),
    row: { key: row.key, held: pantryStock(row) },
  });
  /** The row on the list now of a row or a tile's food, none of a household since left. */
  const rowNow = (from: ToAddRow | ToAddFood) => {
    const seen = typeof from === "object" && "key" in from ? from : list.rowOf(from);

    return seen && list.latestRows().find((row) => row.key === seen.key);
  };
  /** A tile's tap: the food's step, or its row's where it is on the list, over it what is typed. */
  const stepFor = (food: ToAddFood, row = rowNow(food)): PantryAddStep => {
    const typed = typedStock();
    const fromText = field.draft.trim() !== "";

    if (row?.status !== "food")
      return {
        ...markHousehold(queryClient),
        food,
        iconId: iconOf(food),
        initial: typed,
        typed: fromText,
      };
    const step = rowStep(row);
    const { amount, unit, expiryDate } = typed;

    return {
      ...step,
      typed: fromText,
      initial: {
        ...step.initial,
        ...((amount !== null || unit !== null) && { amount, unit }),
        ...(expiryDate !== null && { expiryDate }),
      },
    };
  };

  /** A row's step from the list or its food's tile; a scanned row's opens by its key. The row is
   * the member's from then on: no later reading of its phrase replaces it. Null for a row gone. */
  const openStep = (
    from: ToAddRow | ToAddFood
  ): { step: PantryAddStep } | { scan: string } | null => {
    if (!drawnHere()) return null;
    const row = rowNow(from);

    if (row?.group != null) list.edit(row.key, {});
    if (!(typeof from === "object" && "key" in from)) return { step: stepFor(from, row) };
    if (!row) return null;

    return row.code === null && row.status === "food" ? { step: rowStep(row) } : { scan: row.key };
  };

  return {
    field,
    list,
    canAdd,
    /** A tile's +, or its check: the food onto the list, or its row off it. */
    toggle: (food: ToAddFood) => {
      if (!drawnHere()) return;
      const row = list.rowOf(food);

      if (row) list.remove(row.key);
      else put(food, typedStock());
    },
    /** The start that was kept, and the step it opens at, in the household it was asked in. */
    start,
    startStep: (): PantryAddStep | null =>
      start?.step ? { ...stepFor(start.food), household: start.household } : null,
    openStep,
    /** The Ingredient whose icon a row's food shows. */
    iconOf,
    /** The icons to ask the server for: `offered` and those of picked foods on the list or `steps`.
     * A name shows only an icon already here, so nothing heard leaves the device before Save. */
    askedIcons: (
      offered: readonly (string | null)[],
      ...steps: ReadonlyArray<{ food: ToAddFood | null } | null | undefined>
    ) =>
      [
        ...offered,
        ...[...list.rows, ...(list.held ? [list.held] : [])].map((row) =>
          row.status === "food" ? pickedId(row.food) : null
        ),
        ...steps.map((step) => (step?.food ? pickedId(step.food) : null)),
      ].filter((id): id is string => id !== null),
    /** "From your recipes": the foods the blank field offers. */
    suggestions,
    /** A step's Done, with the food `chosen` where a scan's asked for one or was changed. False where
     * the list refused it; a step from before a household switch changes nothing. */
    finish: (step: PantryAddStep | PantryScanStep, stock: PantryStock, chosen?: ToAddFood) => {
      const food = chosen ?? step.food;

      if (!here<HouseholdMark>(step)) return true;
      if (food === null) return false;
      const key = step.row?.key;
      const there = [...list.latestRows(), list.held].some((row) => row && row.key === key);

      // A row gone while its step was open comes back as a new one, with what was entered.
      if (!step.row || !there) return put(food, stock);
      // Only what changed, so an untouched amount stays a scanned row's own.
      const changed = pantryEntryEdit(step.row.held, stock) ?? {};
      const same = sameChoice(food, step.food);
      const edited = list.edit(step.row.key, same ? changed : { ...changed, food });

      if (!edited) return false;
      const scan = scanOf(step);

      if (scan) {
        if (scan.held) list.put();
      } else if (step.typed) field.clear();

      return true;
    },
    /** A frame's codes: each pack counted with "Add multiple" on (`another`) is a row, else the first
     * is held for its step. `held` is its row's key, and the camera is done; `counted` the packs taken. */
    scanned: (texts: readonly string[], another: boolean) => {
      let counted = 0;

      for (const code of sightings.seen(texts)) {
        const key = list.scan(code, { hold: !another });

        if (key) counted += 1;
        if (key && !another) return { held: key, counted };
      }

      return { held: null, counted };
    },
    scanStep,
    /** Every scan's result so far, each said once: a screen keeps them in one live region. */
    scanResults: said,
    /** Add: saves the list and a typed text that can be added. Null where there was nothing to
     * add; `left` says rows or a text that can't be added stayed behind. A typed text is shown as read among `catalogue`. */
    add: (catalogue: readonly FoundFood[]): { left: boolean } | null => {
      if (!canAdd) return null;
      const { left } = list.save();

      if (!field.canAdd) return { left: left || field.draft.trim() !== "" };
      field.keep(field.typed, catalogue);

      return { left };
    },
  };
}
