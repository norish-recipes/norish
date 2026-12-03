/** The Pantry panel's draft: Remove and Add wait for save, which calls the existing mutations. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto, PantryIngredientDto } from "@norish/shared/contracts";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantryFoodDraft } from "../use-pantry-food-draft";
import { createMockGrocery } from "./test-utils";

const mocks = vi.hoisted(() => ({
  groceries: [] as GroceryDto[],
  removePantry: vi.fn(),
  deleteGroceries: vi.fn(),
  put: vi.fn(),
}));

vi.mock("../../config", () => ({ useSpellingRules: () => BASE_SPELLING_RULES }));
vi.mock("../use-groceries-query", () => ({
  useGroceriesQuery: () => ({ groceries: mocks.groceries }),
}));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ removePantryIngredient: mocks.removePantry }),
}));
vi.mock("../use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({ deleteGroceries: mocks.deleteGroceries }),
}));
vi.mock("../use-put-on-the-list", () => ({ usePutOnTheList: () => ({ put: mocks.put }) }));

const ONION: PantryIngredientDto = {
  id: "p-onion",
  userId: "u1",
  ingredientId: "i-onion",
  name: "onion",
  version: 1,
  ancestorIds: [],
  localeNames: {},
};

const draft = () => renderHook(() => usePantryFoodDraft(ONION, "en"));

describe("usePantryFoodDraft", () => {
  beforeEach(() => {
    mocks.groceries = [];
    mocks.removePantry.mockReset();
    mocks.deleteGroceries.mockReset();
    mocks.put.mockReset();
  });

  it("starts as the food stands, and saving then does nothing", () => {
    mocks.groceries = [createMockGrocery({ id: "g1", name: "onions", ingredientId: "i-onion" })];
    const { result } = draft();

    expect(result.current).toMatchObject({ keep: true, inGroceries: true, dirty: false });
    act(() => result.current.save());
    expect(mocks.removePantry).not.toHaveBeenCalled();
    expect(mocks.deleteGroceries).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it("Remove then Add again leaves it unchanged", () => {
    const { result } = draft();

    act(() => result.current.setKeep(false));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.setKeep(true));
    expect(result.current.dirty).toBe(false);
  });

  it("saves a removal from the Pantry", () => {
    const { result } = draft();

    act(() => result.current.setKeep(false));
    act(() => result.current.save());
    expect(mocks.removePantry).toHaveBeenCalledWith("p-onion");
  });

  it("deletes every matching unchecked grocery, a typed one too", () => {
    mocks.groceries = [
      createMockGrocery({ id: "g1", name: "olijfolie", ingredientId: "i-onion" }),
      createMockGrocery({ id: "g2", name: "Onions", ingredientId: null }),
      createMockGrocery({ id: "g3", name: "onions", ingredientId: "i-onion", isDone: true }),
      createMockGrocery({ id: "g4", name: "milk", ingredientId: "i-milk" }),
    ];
    const { result } = draft();

    act(() => result.current.setInGroceries(false));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.save());
    expect(mocks.deleteGroceries).toHaveBeenCalledWith(["g1", "g2"]);
    expect(mocks.removePantry).not.toHaveBeenCalled();
  });

  it("puts the food in groceries when none is to buy", () => {
    const { result } = draft();

    expect(result.current.inGroceries).toBe(false);
    act(() => result.current.setInGroceries(true));
    act(() => result.current.save());
    expect(mocks.put).toHaveBeenCalledWith(ONION);
    expect(mocks.deleteGroceries).not.toHaveBeenCalled();
  });
});
