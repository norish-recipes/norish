import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { PantryBarcodeDto, PantryBarcodeInput } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { barcodeKey } from "@norish/shared/lib/barcode";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import {
  isHoldablePantryAmount,
  pantryStock,
  readTypedFoods,
  roundPantryAmount,
} from "@norish/shared/lib/pantry";
import { sameFood, sameFoodKeys } from "@norish/shared/lib/spelling-keys";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PickedFood, ToAddFood } from "./types";
import { markHousehold, mayRestore } from "../offline/optimistic-updates";
import { useHousehold } from "../reader/use-household";
import { useTRPCClient } from "../trpc";
import { usePantryMutations } from "./use-pantry-mutations";

type OnePack = NonNullable<PantryBarcodeInput["size"]>;

interface RowBase extends PantryStock {
  /** Stable for the row's life, so a screen can animate and a group can replace it. */
  key: string;
  /** The spoken phrase it came from, its place in that phrase's latest reading, and the name that
   * reading gave it, which a hand edit leaves as heard. */
  group: string | null;
  slot: number;
  heard: string;
  /** Opened or changed by hand: no replacement of its group changes the group. */
  edited: boolean;
  /** The scanned code; null for a food added by name. */
  code: string | null;
  /** How many packs of the code were scanned into the row. */
  scans: number;
  /** One pack's size: the code's answer, else an amount the member set while the row was one pack,
   * which `typed` marks and Save teaches. */
  size: OnePack | null;
  typed: boolean;
  /** The amount is scans × size (a pack of unknown size counts 1) and follows each scan. */
  counted: boolean;
  /** The code's answer has not come yet. */
  waiting: boolean;
}

/** A row is a food, or a scanned code still looking up, or one asking for its food. */
export type ToAddRow = RowBase &
  ({ status: "food"; food: ToAddFood } | { status: "looking" } | { status: "asking" });

/** A food to put on the list: the amount, unit and date it is given are held as they are. */
export interface ToAddDraft extends Partial<PantryStock> {
  food: ToAddFood;
}

/** What a member may change of a row; a food chosen takes a looking or asking row. */
export interface ToAddEdit extends Partial<PantryStock> {
  food?: ToAddFood;
}

/** A phrase's row removed or saved, which a replacement does not bring back. */
type Gone = Pick<RowBase, "slot" | "heard"> & { group: string };

/** What a reading's draft may take: a row of the group, or one removed or saved. */
type Spot = Pick<Gone, "slot" | "heard"> & { row?: ToAddRow; gone?: Gone };

interface List extends HouseholdMark {
  rows: ToAddRow[];
  /** The phrases' groups handed out for this list; a replacement of any other changes nothing. */
  groups: string[];
  gone: Gone[];
  /** One scan or food held off the list while its entry step is open. */
  held: ToAddRow | null;
}

const nameOf = (food: ToAddFood) => (typeof food === "string" ? food : food.name);

/** `scans` packs of `size`, or null where an entry can't hold that much. */
function packsOf(scans: number, size: OnePack | null) {
  const amount = roundPantryAmount(scans * (size?.amount ?? 1));

  return isHoldablePantryAmount(amount) ? { amount, unit: size?.unit ?? null } : null;
}

/** One more pack: the amount follows while it is counted, else one size is added to it. */
function withPack(row: ToAddRow): ToAddRow | null {
  const scans = row.scans + 1;

  if (row.counted) {
    const counted = packsOf(scans, row.size);

    return counted && { ...row, scans, ...counted };
  }
  const unit = row.size?.unit ?? null;

  if (row.amount !== null && row.unit !== unit) return { ...row, scans };
  const amount = roundPantryAmount((row.amount ?? 0) + (row.size?.amount ?? 1));

  return isHoldablePantryAmount(amount) ? { ...row, scans, amount, unit } : null;
}

/** An amount set by hand on one pack the code gave no size for is that pack's size; any other
 * is the row's own. */
function withHandAmount(row: ToAddRow): ToAddRow {
  if (row.code === null) return row;
  if (row.scans !== 1 || (row.size && !row.typed)) return { ...row, counted: false };
  const size = row.amount === null ? null : { amount: row.amount, unit: row.unit };

  return { ...row, size, typed: size !== null, counted: size !== null };
}

/** The amount was set by hand, not counted from packs. */
const handSet = (row: ToAddRow) => row.typed || !row.counted;

/** A food Save adds: not one whose counted amount still waits for its code's size. */
const isReady = (row: ToAddRow): row is Extract<ToAddRow, { status: "food" }> =>
  row.status === "food" && (!row.waiting || handSet(row));

/** The code's answer: its food unless one was chosen, its size unless the member set an amount. A
 * size too large for the packs counted is none, and a row still looking asks for its food. */
function withAnswer(row: ToAddRow, answer: PantryBarcodeDto | null): ToAddRow {
  if (!row.waiting) return row;
  const size = answer?.amount != null ? { amount: answer.amount, unit: answer.unit } : null;
  const counted = size && !handSet(row) ? packsOf(row.scans, size) : null;

  if (size && !handSet(row) && !counted) {
    const asked = { ...row, waiting: false };

    return row.status === "looking" ? { ...asked, status: "asking" } : asked;
  }
  const next = {
    ...row,
    waiting: false,
    ...(size && { size, typed: false, counted: counted !== null }),
    ...counted,
  };
  const food = answer?.food;

  if (row.status !== "looking") return next;
  if (!food) return { ...next, status: "asking" };

  return { ...next, status: "food", food: "ingredientId" in food ? food : food.name };
}

/** Whether two foods are one: a typed name finds a picked food as the Pantry's field does, by the
 * foods it reads, and two names by their spellings. */
export function sameListedFood(a: ToAddFood, b: ToAddFood, rules: SpellingRules): boolean {
  const names = (typed: string, picked: PickedFood) =>
    readTypedFoods(typed, [picked], rules).named.length > 0;

  if (typeof a === "string") return typeof b === "string" ? sameFood(a, b, rules) : names(a, b);

  return typeof b === "string" ? names(b, a) : a.ingredientId === b.ingredientId;
}

/** The Ingredient whose icon each food shows: its own, else that of a `known` food it names by the
 * keys `sameFood` compares, an exact name before another reading, indexed once. For the eye only:
 * the row keeps its name. */
export function foodIcons(known: readonly ToAddFood[], rules: SpellingRules) {
  const byKey = new Map<string, string>();
  const picked = known.filter((food) => typeof food !== "string");
  const keys = picked.map((food) =>
    [food.name, ...Object.values(food.localeNames ?? {})].map((name) => sameFoodKeys(name, rules))
  );

  // Each name's own key first, then its other readings.
  for (const exact of [true, false])
    keys.forEach((names, at) => {
      for (const [own, ...others] of names)
        for (const key of exact ? [own] : others)
          if (key !== undefined && !byKey.has(key)) byKey.set(key, picked[at]!.ingredientId);
    });

  return (food: ToAddFood): string | null => {
    if (typeof food !== "string") return food.ingredientId;
    const key = sameFoodKeys(food, rules).find((one) => byKey.has(one));

    return key === undefined ? null : byKey.get(key)!;
  };
}

/** The list of rows the Add screen, the scanner and the listening view build until Save adds them.
 * It belongs to the household it was made in: a switch empties it and drops a late answer. */
export function usePantryToAdd(
  locale: string,
  rules: SpellingRules,
  first: ToAddFood | null = null
) {
  const client = useTRPCClient();
  const queryClient = useQueryClient();
  const { addPantryIngredient } = usePantryMutations();
  const empty = (): List => ({
    ...markHousehold(queryClient),
    rows: [],
    groups: [],
    gone: [],
    held: null,
  });
  const makeRow = (
    base: Partial<RowBase>,
    what: { status: "food"; food: ToAddFood } | { status: "looking" }
  ): ToAddRow => ({
    key: createClientId(),
    group: null,
    slot: 0,
    heard: "",
    edited: false,
    ...pantryStock({}),
    code: null,
    scans: 0,
    size: null,
    typed: false,
    counted: false,
    waiting: false,
    ...base,
    ...what,
  });

  const [kept, setKept] = useState((): List => ({
    ...empty(),
    rows: first === null ? [] : [makeRow({}, { status: "food", food: first })],
  }));
  // A render before the switch's effect has emptied it reads an empty list too.
  const list = mayRestore(queryClient, kept) ? kept : empty();
  // Read at once by a second scan or a lookup's answer that lands before the next render.
  const listRef = useRef(kept);
  // Every read checks the household, so a switch not yet rendered reads an empty list.
  const current = () => (mayRestore(queryClient, listRef.current) ? listRef.current : empty());
  const commit = (change: (list: List) => List) => {
    listRef.current = change(current());
    setKept(listRef.current);
  };

  // A household switch renders again through its read, and the list empties.
  useHousehold();
  useEffect(() => {
    if (!mayRestore(queryClient, listRef.current)) commit((fresh) => fresh);
  });

  const updateRow = (key: string, change: (row: ToAddRow) => ToAddRow) =>
    commit((now) => ({
      ...now,
      rows: now.rows.map((row) => (row.key === key ? change(row) : row)),
      held: now.held?.key === key ? change(now.held) : now.held,
    }));
  const placeRow = (row: ToAddRow, hold: boolean) =>
    commit((now) => (hold ? { ...now, held: row } : { ...now, rows: [...now.rows, row] }));

  // A name the entry can't hold, or one that names no food, is no row.
  const fits = (food: ToAddFood) =>
    typeof food !== "string" ||
    (!namesNoFood(food) && food.trim().length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH);
  const accepts = (food: ToAddFood | undefined, amount: number | null | undefined) =>
    (food === undefined || fits(food)) && isHoldablePantryAmount(amount ?? null);

  /** The key of the row the pack went to; null for a text that is no barcode, or a pack too many.
   * A code already on the list gets a pack, unless `hold` holds this one off it for its step. */
  const scan = (text: string, { hold = false } = {}): string | null => {
    const code = barcodeKey(text);

    if (code === null) return null;
    const found = hold ? undefined : current().rows.find((row) => row.code === code);

    if (found) {
      const next = withPack(found);

      if (next) updateRow(found.key, () => next);

      return next && found.key;
    }
    const row = makeRow(
      { code, scans: 1, counted: true, waiting: true, amount: 1 },
      { status: "looking" }
    );
    const answered = (answer: PantryBarcodeDto | null) =>
      updateRow(row.key, (one) => withAnswer(one, answer));

    placeRow(row, hold);
    void client.pantry.readBarcode.query({ code }).then(answered, () => answered(null));

    return row.key;
  };

  /** False where nothing was put on the list: an amount or a name the entry can't hold. `hold`
   * holds it off the list for its entry step. */
  const add = (
    food: ToAddFood,
    stock: Partial<PantryStock> = {},
    { hold = false } = {}
  ): boolean => {
    if (!accepts(food, stock.amount)) return false;
    placeRow(makeRow(pantryStock(stock), { status: "food", food }), hold);

    return true;
  };

  /** Puts the held row on the list as a row of its own, also for a code already on it. */
  const put = () =>
    commit((now) => (now.held ? { ...now, rows: [...now.rows, now.held], held: null } : now));
  const drop = () => commit((now) => ({ ...now, held: null }));

  /** False where the row is gone or the change was refused as the field refuses it; a hand edit
   * keeps the row. */
  const edit = (key: string, change: ToAddEdit): boolean => {
    const { food, ...stock } = change;
    const now = current();

    if (!now.rows.some((row) => row.key === key) && now.held?.key !== key) return false;
    if (!accepts(food, stock.amount)) return false;
    updateRow(key, (row) => {
      const changed = { ...row, ...stock, edited: true };
      const next = "amount" in stock || "unit" in stock ? withHandAmount(changed) : changed;

      return food === undefined ? next : { ...next, status: "food", food };
    });

    return true;
  };

  const goneOf = ({ group, slot, heard }: ToAddRow): Gone[] =>
    group === null ? [] : [{ group, slot, heard }];

  const remove = (key: string) =>
    commit((now) => ({
      ...now,
      rows: now.rows.filter((row) => row.key !== key),
      gone: [...now.gone, ...now.rows.filter((row) => row.key === key).flatMap(goneOf)],
      held: now.held?.key === key ? null : now.held,
    }));

  /** A group for a phrase's rows, which a household switch forgets with the list. */
  const startGroup = (): string => {
    const group = createClientId();

    commit((now) => ({ ...now, groups: [...now.groups, group] }));

    return group;
  };

  /** Puts a phrase's rows in place of its earlier ones, at the place the group had. Each draft
   * takes the row or removal heard as the same food, at its place first, else the one at its
   * place. A row removed or saved stays gone, and with `untouched` leaves the whole group as it
   * is; a row the member opened always does. */
  const replaceGroup = (group: string, drafts: readonly ToAddDraft[], untouched = false) =>
    commit((now) => {
      if (!now.groups.includes(group)) return now;
      const mine = now.rows.filter((row) => row.group === group);

      if (mine.some((row) => row.edited)) return now;
      if (untouched && now.gone.some((gone) => gone.group === group)) return now;
      const spots: Spot[] = [
        ...mine.map((row) => ({ slot: row.slot, heard: row.heard, row })),
        ...now.gone.flatMap((gone) => (gone.group === group ? [{ ...gone, gone }] : [])),
      ];
      const taken = new Map<number, Spot>();
      const take = (matches: (spot: Spot, name: string, slot: number) => boolean) =>
        drafts.forEach((draft, slot) => {
          const free = spots.filter((spot) => ![...taken.values()].includes(spot));
          const spot = taken.has(slot)
            ? undefined
            : free.find((one) => matches(one, nameOf(draft.food), slot));

          if (spot) taken.set(slot, spot);
        });

      const named = (spot: Spot, name: string) => sameFood(spot.heard, name, rules);

      take((spot, name, slot) => named(spot, name) && spot.slot === slot);
      take(named);
      take((spot, _, slot) => spot.slot === slot);
      const slotOf = (spot: Spot) => [...taken].find(([, one]) => one === spot)?.[0];

      const made = drafts.flatMap((draft, slot): ToAddRow[] => {
        const spot = taken.get(slot);

        if (spot?.gone || !accepts(draft.food, draft.amount)) return [];
        const { food, ...stock } = draft;

        return [
          makeRow(
            {
              ...pantryStock(stock),
              key: spot?.row?.key ?? createClientId(),
              group,
              slot,
              heard: nameOf(food),
            },
            { status: "food", food }
          ),
        ];
      });
      const gone = now.gone.map((one) => {
        const spot = spots.find((each) => each.gone === one);
        const slot = spot && slotOf(spot);

        return slot === undefined ? one : { ...one, slot };
      });
      const at = now.rows.findIndex((row) => row.group === group);
      const others = now.rows.filter((row) => row.group !== group);
      const place =
        at < 0 ? others.length : now.rows.slice(0, at).filter((row) => row.group !== group).length;

      return {
        ...now,
        rows: [...others.slice(0, place), ...made, ...others.slice(place)],
        gone,
      };
    });

  /** Adds every ready row and takes it off the list; the rest stay, and `left` says so. */
  const save = (): { added: number; left: boolean } => {
    const { rows } = current();
    const ready = rows.filter(isReady);

    ready.forEach((row) => {
      const { food, code, size } = row;
      const name = foodDisplayName(food, locale);
      const barcode = code === null ? undefined : { code, ...(row.typed && size && { size }) };

      void addPantryIngredient(
        food,
        name,
        { amount: row.amount, unit: row.unit, expiryDate: row.expiryDate },
        { oneFood: true, locale, barcode }
      );
    });
    commit((now) => ({
      ...now,
      rows: now.rows.filter((row) => !isReady(row)),
      gone: [...now.gone, ...ready.flatMap(goneOf)],
    }));

    return { added: ready.length, left: rows.length > ready.length };
  };

  /** The row of this food, for a tile to tell whether its food is on the list. */
  const rowOf = (food: ToAddFood): ToAddRow | undefined =>
    list.rows.find((row) => row.status === "food" && sameListedFood(food, row.food, rules));

  return {
    rows: list.rows,
    held: list.held,
    /** True where Save would add something. */
    canSave: list.rows.some(isReady),
    /** How many packs were scanned onto the list, which "To add" says beside it. */
    packs: list.rows.reduce((sum, row) => sum + (row.code === null ? 0 : row.scans), 0),
    scan,
    add,
    put,
    drop,
    edit,
    remove,
    startGroup,
    replaceGroup,
    save,
    rowOf,
    /** The rows as of the last change, before it renders. */
    latestRows: () => current().rows,
  };
}
