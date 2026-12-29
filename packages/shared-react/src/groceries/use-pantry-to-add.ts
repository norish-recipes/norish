import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { PantryBarcodeDto, PantryBarcodeInput } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { barcodeKey, writtenBarcode } from "@norish/shared/lib/barcode";
import { foodDisplayName, foodName } from "@norish/shared/lib/ingredient-names";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import {
  isHoldablePantryAmount,
  pantryStock,
  roundPantryAmount,
  sameListedFood,
} from "@norish/shared/lib/pantry";
import { sameFood } from "@norish/shared/lib/spelling-keys";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { ToAddFood } from "./types";
import { currentHousehold } from "../offline/household";
import { draftHere, markHousehold } from "../offline/optimistic-updates";
import { useHousehold } from "../reader/use-household";
import { useTRPCClient } from "../trpc";
import { usePantryMutations } from "./use-pantry-mutations";

type OnePack = NonNullable<PantryBarcodeInput["size"]>;

interface RowBase extends PantryStock {
  /** Stable for the row's life, so a screen can animate and a group can replace it. */
  key: string;
  /** The spoken phrase it came from, and the name and amount that phrase's latest reading gave it,
   * which a hand edit leaves as heard. */
  group: string | null;
  heard: string;
  heardStock: Pick<PantryStock, "amount" | "unit"> | null;
  /** Opened or changed by hand: no replacement of its group changes the row. */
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
  /** The Store a grocery's row was given by hand; null where it goes where it went before. */
  storeId: string | null;
}

/** A row is a food, or a scanned code still looking up, or one asking for its food. */
export type ToAddRow = RowBase &
  ({ status: "food"; food: ToAddFood } | { status: "looking" } | { status: "asking" });

/** What a scanned code's row says until it has a food: the key of its words, and the code. */
export const scannedCode = ({ status, code }: ToAddRow) => {
  const asking = status === "asking";

  return {
    asking,
    words: asking ? ("whichFood" as const) : ("lookingUp" as const),
    code: writtenBarcode(code ?? ""),
  };
};

/** A food to put on the list: the amount, unit and date it is given are held as they are. */
type ToAddDraft = Partial<PantryStock> & { food: ToAddFood };

/** What a member may change of a row; a food chosen takes a looking or asking row. */
type ToAddEdit = Partial<PantryStock> & { food?: ToAddFood; storeId?: string | null };

/** A phrase's row removed or saved, which a replacement does not bring back. */
type Gone = Pick<RowBase, "group" | "heard" | "heardStock">;

interface List extends HouseholdMark {
  /** Another one after a household switch. */
  id: string;
  rows: ToAddRow[];
  /** The phrases' groups handed out for this list; a replacement of any other changes nothing. */
  groups: string[];
  gone: Gone[];
  /** One scan or food held off the list while its entry step is open. */
  held: ToAddRow | null;
}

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

/** The list of rows an Add screen, the scanner and the listening view build until a save `take`s
 * them. It belongs to the household it was made in: a switch empties it and drops a late answer. */
export function useToAdd(rules: SpellingRules, first: ToAddFood | null = null) {
  const client = useTRPCClient();
  const queryClient = useQueryClient();
  const empty = (): List => ({
    ...markHousehold(queryClient),
    id: createClientId(),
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
    heard: "",
    heardStock: null,
    edited: false,
    ...pantryStock({}),
    code: null,
    scans: 0,
    size: null,
    typed: false,
    counted: false,
    waiting: false,
    storeId: null,
    ...base,
    ...what,
  });

  const [kept, setKept] = useState((): List => ({
    ...empty(),
    rows: first === null ? [] : [makeRow({}, { status: "food", food: first })],
  }));
  // A render before the switch's effect has emptied it reads an empty list too.
  const here = (from: List) => draftHere(currentHousehold(queryClient), from);
  const list = here(kept) ?? empty();
  // Read at once by a second scan or a lookup's answer that lands before the next render.
  const listRef = useRef(kept);
  // Every read checks the household, so a switch not yet rendered reads an empty list.
  const current = () => here(listRef.current) ?? empty();
  const commit = (change: (list: List) => List) => {
    listRef.current = change(current());
    setKept(listRef.current);
  };

  // The household's read renders again: its first names the list's, a switch empties the list.
  useHousehold();
  useEffect(() => {
    if (here(listRef.current) !== listRef.current) commit((now) => now);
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

  /** The new row's key; null where nothing was put on the list: an amount or a name the entry can't
   * hold. `hold` holds it off the list for its entry step. A `written` grocery is taken as it
   * stands, as typing one adds it. */
  const add = (
    food: ToAddFood,
    stock: Partial<PantryStock> = {},
    { hold = false, written = false } = {}
  ): string | null => {
    if (!written && !accepts(food, stock.amount)) return null;
    const row = makeRow(pantryStock(stock), { status: "food", food });

    placeRow(row, hold);

    return row.key;
  };

  /** Puts the held row on the list as a row of its own, also for a code already on it. */
  const put = () =>
    commit((now) => (now.held ? { ...now, rows: [...now.rows, now.held], held: null } : now));
  const drop = () => commit((now) => ({ ...now, held: null }));

  /** False where the row is gone or the change was refused as the field refuses it; a hand edit
   * keeps the row. */
  const edit = (key: string, change: ToAddEdit, { written = false } = {}): boolean => {
    const { food, ...stock } = change;
    const now = current();

    if (!now.rows.some((row) => row.key === key) && now.held?.key !== key) return false;
    if (!written && !accepts(food, stock.amount)) return false;
    updateRow(key, (row) => {
      const changed = { ...row, ...stock, edited: true };
      const next = "amount" in stock || "unit" in stock ? withHandAmount(changed) : changed;

      return food === undefined ? next : { ...next, status: "food", food };
    });

    return true;
  };

  const goneOf = ({ group, heard, heardStock }: ToAddRow): Gone[] =>
    group === null ? [] : [{ group, heard, heardStock }];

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

  /** A phrase's newest rows in place of its earlier ones, but for those the member opened, removed or
   * saved. Says of each draft whether it became a food: a name or amount too large is refused. */
  const replaceGroup = (group: string, drafts: readonly ToAddDraft[]): boolean[] => {
    const taken = drafts.map(() => false);

    commit((now) => {
      if (!now.groups.includes(group)) return now;
      const mine = now.rows.filter((row) => row.group === group);
      const opened = mine.filter((row) => row.edited);
      const gone = now.gone.filter((one) => one.group === group);
      const unsettled = mine.filter((row) => !row.edited);
      const mentions = drafts.map(({ food, ...stock }) => ({ food, stock: pantryStock(stock) }));
      const rowOfMention = new Map<number, ToAddRow | Gone>();
      const left = (from: readonly Gone[]) => {
        const matched = [...rowOfMention.values()];

        return from.filter((row) => !matched.includes(row));
      };

      for (const byAmount of [true, false])
        for (const row of left([...opened, ...gone, ...unsettled])) {
          const { heard, heardStock } = row;
          const same = mentions.flatMap(({ food, stock }, at) =>
            !rowOfMention.has(at) && sameFood(heard, foodName(food), rules) ? [{ at, stock }] : []
          );
          const rowsLeft = left(unsettled).filter((one) => sameFood(one.heard, heard, rules));

          if (gone.includes(row) && same.length <= rowsLeft.length) continue;
          const mention = same.find(
            ({ stock }) =>
              !byAmount || (stock.amount === heardStock?.amount && stock.unit === heardStock.unit)
          );

          if (mention) rowOfMention.set(mention.at, row);
        }

      const made = mentions.flatMap(({ food, stock }, at): ToAddRow[] => {
        const row = rowOfMention.get(at);

        taken[at] = row !== undefined || accepts(food, stock.amount);
        if (row && !("key" in row)) return [];
        if (row?.edited) return [row];
        if (!taken[at]) return [];
        const base = {
          ...stock,
          key: row?.key ?? createClientId(),
          group,
          heard: foodName(food),
          heardStock: stock,
        };

        return [makeRow(base, { status: "food", food })];
      });
      const unnamed = opened.filter((row) => !made.includes(row));
      // Where the phrase was said: at its own rows, else before those of the phrases after it.
      const from = now.groups.slice(now.groups.indexOf(group));
      const at = now.rows.findIndex((row) => row.group !== null && from.includes(row.group));
      const others = now.rows.filter((row) => row.group !== group);
      const place =
        at < 0 ? others.length : now.rows.slice(0, at).filter((row) => row.group !== group).length;

      return {
        ...now,
        // An opened row the reading no longer names stays too, before the rest.
        rows: [...others.slice(0, place), ...unnamed, ...made, ...others.slice(place)],
      };
    });

    return taken;
  };

  /** Takes every ready row `which` picks off the list to be added; the rest stay, and `left` says
   * so. `putBack` returns them to their places, unless the household has changed. */
  const take = (which: (row: ToAddRow) => boolean = () => true) => {
    const { rows, id } = current();
    const ready = rows.filter(isReady).filter(which);
    const gone = ready.flatMap(goneOf);

    commit((now) => ({
      ...now,
      rows: now.rows.filter((row) => !ready.some(({ key }) => key === row.key)),
      gone: [...now.gone, ...gone],
    }));
    const putBack = () =>
      commit((now) => {
        if (now.id !== id) return now;
        const next = [...now.rows];

        // After the row it followed, so that what was added since stays below.
        for (const [at, row] of rows.entries()) {
          if (!ready.some(({ key }) => key === row.key)) continue;
          const before = rows.slice(0, at).map(({ key }) => key);
          const after = Math.max(
            -1,
            ...before.map((one) => next.findIndex(({ key }) => key === one))
          );

          next.splice(after + 1, 0, row);
        }

        return { ...now, rows: next, gone: now.gone.filter((one) => !gone.includes(one)) };
      });

    return { ready, left: rows.length > ready.length, putBack };
  };

  /** The row of this food, for a tile to tell whether its food is on the list. */
  const rowOf = (food: ToAddFood): ToAddRow | undefined =>
    list.rows.find((row) => row.status === "food" && sameListedFood(food, row.food, rules));

  return {
    /** The household these rows were drawn for. */
    household: list.household,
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
    take,
    rowOf,
    /** The rows as of the last change, before it renders. */
    latestRows: () => current().rows,
  };
}

/** A "to add" list as a talk fills it. */
export type TalkList = Pick<
  ReturnType<typeof useToAdd>,
  "startGroup" | "replaceGroup" | "latestRows"
> & {
  /** It holds no dates, so a day said is a word left over. */
  undated?: boolean;
  /** Rows taken off it to be added are not in yet. */
  adding?: boolean;
};

/** The Pantry's "to add" list, which Save adds through the existing add. */
export function usePantryToAdd(
  locale: string,
  rules: SpellingRules,
  first: ToAddFood | null = null
) {
  const { take, ...list } = useToAdd(rules, first);
  const { addPantryIngredient } = usePantryMutations();

  /** Adds every ready row and takes it off the list; the rest stay, and `left` says so. */
  const save = (): { added: number; left: boolean } => {
    const { ready, left } = take();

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

    return { added: ready.length, left };
  };

  return { ...list, save };
}
