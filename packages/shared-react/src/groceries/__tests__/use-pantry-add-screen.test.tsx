import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pantryStock } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantryAddScreen } from "../use-pantry-add-screen";

const addPantryIngredient = vi.fn();

vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-15" }));
vi.mock("../../reader/use-household", () => ({ useHousehold: () => null }));
const readBarcode = vi.fn();

vi.mock("../../trpc", () => ({
  useTRPCClient: () => ({ pantry: { readBarcode: { query: readBarcode } } }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("../../offline/optimistic-updates", () => ({
  markHousehold: () => ({}),
  mayRestore: () => true,
}));

const garlic = { ingredientId: "i-garlic", name: "garlic" };
const screen = () => renderHook(() => usePantryAddScreen([], "en", BASE_SPELLING_RULES)).result;

beforeEach(() => vi.clearAllMocks());

describe("usePantryAddScreen", () => {
  it("puts a tile's food on the list and takes it off again, adding nothing yet", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    expect(result.current.list.rows).toMatchObject([{ food: garlic, ...pantryStock({}) }]);
    expect(addPantryIngredient).not.toHaveBeenCalled();

    act(() => result.current.toggle(garlic));
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.canAdd).toBe(false);
  });

  it("gives a food picked while typing the text's amount, and empties the field", () => {
    const result = screen();

    act(() => result.current.field.setDraft("3 gar"));
    expect(result.current.stepFor(garlic).initial.amount).toBe(3);
    act(() => result.current.toggle(garlic));

    expect(result.current.list.rows).toMatchObject([{ food: garlic, amount: 3 }]);
    expect(result.current.field.draft).toBe("");
  });

  it("corrects a row through its step", () => {
    const result = screen();

    act(() => void result.current.finish(result.current.stepFor(garlic), pantryStock({})));
    const row = result.current.list.rows[0]!;

    if (row.status !== "food") throw new Error("not a food row");
    const step = result.current.rowStep(row);

    act(() => void result.current.finish(step, { ...step.initial, expiryDate: "2027-03-03" }));
    expect(result.current.list.rows).toMatchObject([
      { key: row.key, amount: null, expiryDate: "2027-03-03" },
    ]);
  });

  it("opens the row of a food already on the list, with what is typed applied", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    const { key } = result.current.list.rows[0]!;

    expect(result.current.stepFor(garlic).row?.key).toBe(key);

    act(() => result.current.field.setDraft("3 gar"));
    const step = result.current.stepFor(garlic);

    expect(step).toMatchObject({ row: { key }, initial: { amount: 3 } });
    act(() => void result.current.finish(step, step.initial));
    expect(result.current.list.rows).toMatchObject([{ key, amount: 3 }]);
    expect(result.current.list.rows).toHaveLength(1);
    expect(result.current.field.draft).toBe("");
  });

  it("adds the list and the typed text together", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    act(() => result.current.field.setDraft("2 saffron"));
    act(() => void result.current.add([]));

    expect(addPantryIngredient.mock.calls.map(([food]) => food)).toEqual([garlic, "saffron"]);
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.field.draft).toBe("");
  });

  it("keeps a typed text it can't add, and says something was left", () => {
    const result = screen();
    let answer: unknown;

    act(() => result.current.toggle(garlic));
    act(() => result.current.field.setDraft("g"));
    act(() => void (answer = result.current.add([])));

    expect(addPantryIngredient.mock.calls.map(([food]) => food)).toEqual([garlic]);
    expect(result.current.field.draft).toBe("g");
    expect(answer).toEqual({ left: true });
  });

  it("has nothing to add while the list and the field are empty", () => {
    const result = screen();
    let answer: unknown;

    act(() => void (answer = result.current.add([])));
    expect(answer).toBeNull();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });

  describe("scanning", () => {
    const MILK = "8718907412308";
    const BUTTER = "5410188031300";
    const milk = { ingredientId: "i-milk", name: "milk" };
    const answer = (food: unknown, amount: number | null = null, unit: string | null = null) =>
      readBarcode.mockResolvedValueOnce({ food, amount, unit });

    it("with Add another on, puts each code on the list and holds none", async () => {
      answer(milk, 1, "l");
      answer(null);
      const result = screen();

      act(() => void expect(result.current.scanned([MILK, BUTTER], true)).toBe(false));
      await act(async () => {});
      expect(result.current.list.held).toBeNull();
      expect(result.current.list.rows).toMatchObject([
        { status: "food", food: milk, amount: 1, unit: "l" },
        { status: "asking", code: BUTTER },
      ]);
    });

    it("with Add another off, holds the first code for its step, and Done puts it on the list", async () => {
      answer(milk, 1, "l");
      const result = screen();

      act(() => void expect(result.current.scanned([MILK, BUTTER], false)).toBe(true));
      expect(result.current.list.rows).toEqual([]);
      expect(result.current.scanStep(result.current.list.held!)).toBeNull();
      await act(async () => {});
      const step = result.current.scanStep(result.current.list.held!)!;

      expect(step).toMatchObject({ held: true, food: milk, size: { amount: 1, unit: "l" } });
      act(
        () => void result.current.finishScan(step, { ...step.initial, expiryDate: "2027-01-02" })
      );
      expect(result.current.list.held).toBeNull();
      expect(result.current.list.rows).toMatchObject([
        { food: milk, code: MILK, amount: 1, expiryDate: "2027-01-02" },
      ]);
    });

    it("asks for a code with no food, and Done needs one", async () => {
      answer(null);
      const result = screen();

      act(() => void result.current.scanned([BUTTER], true));
      await act(async () => {});
      const step = result.current.scanStep(result.current.list.rows[0]!)!;

      expect(step).toMatchObject({ held: false, food: null, code: BUTTER });
      act(() => void expect(result.current.finishScan(step, step.initial)).toBe(false));
      act(() => void result.current.finishScan(step, step.initial, "butter"));
      expect(result.current.list.rows).toMatchObject([{ status: "food", food: "butter" }]);
    });
  });
});
