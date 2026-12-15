import { useRef, useState } from "react";

import type { PantryBarcodeDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { barcodeKey } from "@norish/shared/lib/barcode";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import { isHoldablePantryAmount, pantryStock, roundPantryAmount } from "@norish/shared/lib/pantry";
import { foodKey } from "@norish/shared/lib/spelling-keys";

import type { PickedFood } from "./types";
import { useTRPCClient } from "../trpc";
import { usePantryMutations } from "./use-pantry-mutations";

/** What one pack holds, as the code's answer gave it. */
export interface PackSize {
  amount: number;
  unit: string | null;
}

interface RowBase extends PantryStock {
  /** Stable for the row's life, so a screen can animate and a group can replace it. */
  key: string;
  /** The spoken phrase it came from, and its place in that phrase's reading. */
  group: string | null;
  slot: number;
  /** Changed by hand: a replacement of its group leaves it alone. */
  edited: boolean;
  /** The scanned code; null for a food added by name. */
  code: string | null;
  /** Packs scanned, and while the amount is still packs × size the same count, else null. */
  scans: number;
  packs: number | null;
  /** One pack's size where the code's answer gave it. */
  size: PackSize | null;
}

/** A row is a food, or a scanned code still looking up, or one asking for its food. */
export type ToAddRow = RowBase &
  ({ status: "food"; food: string | PickedFood } | { status: "looking" } | { status: "asking" });

/** A food to put on the list: the amount, unit and date it is given are held as they are. */
export interface ToAddDraft extends Partial<PantryStock> {
  food: string | PickedFood;
}

/** What a member may change of a row; a food chosen takes a looking or asking row. */
export interface ToAddEdit extends Partial<PantryStock> {
  food?: string | PickedFood;
}

interface List {
  rows: ToAddRow[];
  /** Group slots the member removed, which a replacement does not bring back. */
  gone: ReadonlySet<string>;
}

const slotKey = (group: string, slot: number) => `${group}:${slot}`;

const NOT_SCANNED = { code: null, scans: 0, packs: null, size: null } as const;

/** The list of rows the Add screen, the scanner and the listening view build until Save adds them. */
export function usePantryToAdd(locale: string, rules: SpellingRules) {
  const client = useTRPCClient();
  const { addPantryIngredient } = usePantryMutations();
  const [list, setList] = useState<List>({ rows: [], gone: new Set() });
  // Read at once by a second scan or a lookup's answer that lands before the next render.
  const held = useRef(list);
  const commit = (change: (current: List) => List) => {
    held.current = change(held.current);
    setList(held.current);
  };
  const setRows = (change: (rows: ToAddRow[]) => ToAddRow[]) =>
    commit((current) => ({ ...current, rows: change(current.rows) }));
  const replaceRow = (key: string, change: (row: ToAddRow) => ToAddRow) =>
    setRows((rows) => rows.map((row) => (row.key === key ? change(row) : row)));

  // A name the entry can't hold, or one that names no food, is no row.
  const fits = (food: string | PickedFood) =>
    typeof food !== "string" ||
    (!namesNoFood(food) && food.trim().length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH);
  const accepts = (food: string | PickedFood | undefined, amount: number | null | undefined) =>
    (food === undefined || fits(food)) && isHoldablePantryAmount(amount ?? null);

  const makeRow = (
    base: Partial<RowBase>,
    what: { status: "food"; food: string | PickedFood } | { status: "looking" | "asking" }
  ): ToAddRow => ({
    key: createClientId(),
    group: null,
    slot: 0,
    edited: false,
    ...pantryStock({}),
    ...NOT_SCANNED,
    ...base,
    ...what,
  });

  /** One more pack: the amount follows while it is packs × size, else one size is added to it. */
  const withPack = (row: ToAddRow): ToAddRow | null => {
    const one = row.size?.amount ?? 1;
    const unit = row.size?.unit ?? null;
    const scans = row.scans + 1;

    if (row.packs !== null) {
      const amount = roundPantryAmount(scans * one);

      return isHoldablePantryAmount(amount) ? { ...row, scans, packs: scans, amount } : null;
    }
    if (row.amount !== null && row.unit !== unit) return { ...row, scans };
    const amount = roundPantryAmount((row.amount ?? 0) + one);

    return isHoldablePantryAmount(amount) ? { ...row, scans, amount, unit } : null;
  };

  const answered = (key: string, answer: PantryBarcodeDto | null) =>
    replaceRow(key, (row): ToAddRow => {
      // Gone, or a food chosen by hand since: the member's word stands.
      if (row.status !== "looking") return row;
      const size = answer?.amount != null ? { amount: answer.amount, unit: answer.unit } : null;
      const counted =
        size && row.packs !== null ? roundPantryAmount(row.scans * size.amount) : null;
      const resized =
        size && counted !== null && isHoldablePantryAmount(counted)
          ? { amount: counted, unit: size.unit }
          : {};
      const food = answer?.food;

      if (!food) return { ...row, size, ...resized, status: "asking" };

      return {
        ...row,
        size,
        ...resized,
        status: "food",
        food: "ingredientId" in food ? food : food.name,
      };
    });

  /** Adds nothing for a text that is no barcode. A code already on the list gets a pack. */
  const scan = (text: string): boolean => {
    const code = barcodeKey(text);

    if (code === null) return false;
    const found = held.current.rows.find((row) => row.code === code);

    if (found) {
      const next = withPack(found);

      if (next) replaceRow(found.key, () => next);

      return next !== null;
    }
    const row = makeRow({ code, scans: 1, packs: 1, amount: 1 }, { status: "looking" });

    setRows((rows) => [...rows, row]);
    void client.pantry.readBarcode.query({ code }).then(
      (answer) => answered(row.key, answer),
      () => answered(row.key, null)
    );

    return true;
  };

  /** False where nothing was put on the list: an amount or a name the entry can't hold. */
  const add = (food: string | PickedFood, stock: Partial<PantryStock> = {}): boolean => {
    if (!accepts(food, stock.amount)) return false;
    setRows((rows) => [...rows, makeRow(pantryStock(stock), { status: "food", food })]);

    return true;
  };

  /** False where the change was refused as the field refuses it; a hand edit keeps the row. */
  const edit = (key: string, change: ToAddEdit): boolean => {
    const { food, ...stock } = change;

    if (!accepts(food, stock.amount)) return false;
    replaceRow(key, (row) => {
      const handSet = "amount" in stock || "unit" in stock;
      const next = { ...row, ...stock, edited: true, packs: handSet ? null : row.packs };

      return (food === undefined ? next : { ...next, status: "food", food }) as ToAddRow;
    });

    return true;
  };

  const remove = (key: string) =>
    commit(({ rows, gone }) => {
      const row = rows.find((one) => one.key === key);

      return {
        rows: rows.filter((one) => one.key !== key),
        gone: row?.group ? new Set(gone).add(slotKey(row.group, row.slot)) : gone,
      };
    });

  /** Puts a phrase's rows in place of its earlier ones, at the place the group had. A row the
   * member edited stays, and one they removed stays removed. */
  const replaceGroup = (group: string, drafts: readonly ToAddDraft[]) =>
    commit(({ rows, gone }) => {
      const mine = rows.filter((row) => row.group === group);
      const made = drafts.flatMap((draft, slot) => {
        const kept = mine.find((row) => row.slot === slot);

        if (gone.has(slotKey(group, slot)) || kept?.edited || !accepts(draft.food, draft.amount))
          return kept?.edited ? [kept] : [];
        const { food, ...stock } = draft;

        return [
          makeRow(
            { ...pantryStock(stock), key: kept?.key ?? createClientId(), group, slot },
            { status: "food", food }
          ),
        ];
      });
      const beyond = mine.filter((row) => row.edited && row.slot >= drafts.length);
      const at = rows.findIndex((row) => row.group === group);
      const others = rows.filter((row) => row.group !== group);
      const place =
        at < 0 ? others.length : rows.slice(0, at).filter((row) => row.group !== group).length;

      return {
        rows: [...others.slice(0, place), ...made, ...beyond, ...others.slice(place)],
        gone,
      };
    });

  /** Adds every row with a food and takes it off the list; the rest stay, and `left` says so. */
  const save = (): { added: number; left: boolean } => {
    const { rows } = held.current;
    const ready = rows.filter((row) => row.status === "food");

    // A scanned pack's size is sent only where the member is the first to give it, with the amount.
    ready.forEach((row) => {
      if (row.status !== "food") return;
      const { food, code } = row;
      const first =
        row.size === null && row.scans === 1 && row.packs === null && row.amount !== null;
      const name = typeof food === "string" ? food : ingredientDisplayName(food, locale);
      const barcode =
        code === null
          ? undefined
          : { code, ...(first && { size: { amount: row.amount!, unit: row.unit } }) };

      void addPantryIngredient(
        food,
        name,
        { amount: row.amount, unit: row.unit, expiryDate: row.expiryDate },
        { splitCommas: true, locale, barcode }
      );
    });
    setRows((current) => current.filter((row) => row.status !== "food"));

    return { added: ready.length, left: rows.length > ready.length };
  };

  /** The key of a row of this food, for a tile to tell whether its food is on the list. */
  const keyOf = (food: string | PickedFood): string | null =>
    list.rows.find(
      (row) =>
        row.status === "food" &&
        (typeof food === "string" || typeof row.food === "string"
          ? typeof food === "string" &&
            typeof row.food === "string" &&
            foodKey(food, rules) === foodKey(row.food, rules)
          : food.ingredientId === row.food.ingredientId)
    )?.key ?? null;

  return {
    rows: list.rows,
    /** True where Save would add something. */
    canSave: list.rows.some((row) => row.status === "food"),
    scan,
    add,
    edit,
    remove,
    replaceGroup,
    save,
    keyOf,
  };
}
