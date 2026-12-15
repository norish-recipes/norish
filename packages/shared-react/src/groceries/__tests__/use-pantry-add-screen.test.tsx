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
vi.mock("../../trpc", () => ({ useTRPCClient: () => ({}) }));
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

  it("adds the list and the typed text together", () => {
    const result = screen();

    act(() => result.current.toggle(garlic));
    act(() => result.current.field.setDraft("2 saffron"));
    act(() => void result.current.add([]));

    expect(addPantryIngredient.mock.calls.map(([food]) => food)).toEqual([garlic, "saffron"]);
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.field.draft).toBe("");
  });

  it("has nothing to add while the list and the field are empty", () => {
    const result = screen();
    let answer: unknown;

    act(() => void (answer = result.current.add([])));
    expect(answer).toBeNull();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });
});
