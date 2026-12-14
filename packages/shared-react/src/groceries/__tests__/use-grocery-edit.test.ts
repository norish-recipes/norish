import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto, RecurringGroceryDto } from "@norish/shared/contracts";

import { useDeleteGrocery, useGroceryEdit } from "../use-grocery-edit";

const mutations = vi.hoisted(() => ({
  deleteGroceries: vi.fn(),
  createRecurringGrocery: vi.fn(),
  updateGrocery: vi.fn(),
  updateRecurringGrocery: vi.fn(),
  deleteRecurringGrocery: vi.fn(),
}));

vi.mock("../use-groceries-mutations", () => ({ useGroceriesMutations: () => mutations }));

const grocery = { id: "g1", storeId: "s1" } as unknown as GroceryDto;
const milk = { id: "g1", storeId: "s1", name: "milk", amount: null, unit: null } as GroceryDto;
const eggs = { id: "g1", storeId: "s1", name: "eggs", amount: 2, unit: "Trays" } as GroceryDto;
const oil = { id: "g1", storeId: "s1", name: "Öl", amount: 2, unit: "tablespoon" } as GroceryDto;
const recurring = { id: "r1" } as unknown as RecurringGroceryDto;
const weekly = { rule: "week", interval: 1, weekday: 1 } as const;
const asId = (unit: string) => unit;

/** A unit formatter before the units map has loaded (the id) and after (the word). */
const formatterOf =
  (words: Record<string, string>) =>
  (unit: string): string =>
    words[unit] ?? unit;

describe("useGroceryEdit", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates a plain grocery", () => {
    renderHook(() => useGroceryEdit(grocery, null, asId)).result.current.save(
      "milk",
      null,
      "s2",
      3
    );

    expect(mutations.updateGrocery).toHaveBeenCalledExactlyOnceWith("g1", "milk", "s2", 3);
  });

  it("turns a plain grocery that gains a repeat into a repeating one, keeping its Store", () => {
    renderHook(() => useGroceryEdit(grocery, null, asId)).result.current.save("milk", weekly);

    expect(mutations.createRecurringGrocery).toHaveBeenCalledExactlyOnceWith(
      "milk",
      weekly,
      "s1",
      undefined,
      "g1"
    );
    expect(mutations.deleteGroceries).toHaveBeenCalledExactlyOnceWith(["g1"]);
  });

  it("updates the repeat of a repeating grocery", () => {
    renderHook(() => useGroceryEdit(grocery, recurring, asId)).result.current.save("milk", weekly);

    expect(mutations.updateRecurringGrocery).toHaveBeenCalledExactlyOnceWith(
      "r1",
      "g1",
      "milk",
      weekly,
      undefined,
      undefined
    );
  });

  it("writes nothing when the text, Store, amount bought and repeat are as they were", () => {
    const repeating = {
      id: "r1",
      recurrenceRule: "week",
      recurrenceInterval: 1,
      recurrenceWeekday: 1,
    } as unknown as RecurringGroceryDto;

    renderHook(() => useGroceryEdit(eggs, null, asId)).result.current.save(
      "2 Trays eggs ",
      null,
      undefined,
      null
    );
    renderHook(() => useGroceryEdit(milk, repeating, asId)).result.current.save(
      "milk",
      { ...weekly },
      undefined,
      null
    );

    expect(mutations.updateGrocery).not.toHaveBeenCalled();
    expect(mutations.updateRecurringGrocery).not.toHaveBeenCalled();
  });

  it("still saves an unchanged text whose Store or repeat changed", () => {
    renderHook(() => useGroceryEdit(milk, null, asId)).result.current.save(
      "milk",
      null,
      "s2",
      null
    );
    renderHook(() => useGroceryEdit(milk, null, asId)).result.current.save(
      "milk",
      weekly,
      undefined,
      null
    );

    expect(mutations.updateGrocery).toHaveBeenCalledExactlyOnceWith("g1", "milk", "s2", null);
    expect(mutations.createRecurringGrocery).toHaveBeenCalledOnce();
  });

  it("deletes a repeating grocery's repeat, and a plain grocery itself", () => {
    renderHook(() => useGroceryEdit(grocery, recurring, asId)).result.current.remove();
    expect(mutations.deleteRecurringGrocery).toHaveBeenCalledExactlyOnceWith("r1");

    renderHook(() => useGroceryEdit(grocery, null, asId)).result.current.remove();
    expect(mutations.deleteGroceries).toHaveBeenCalledExactlyOnceWith(["g1"]);
  });
});

describe("useGroceryEdit, its field", () => {
  beforeEach(() => vi.clearAllMocks());

  it("follows the start text while the units map loads, and an untouched save writes nothing", () => {
    const { result, rerender } = renderHook(({ format }) => useGroceryEdit(oil, null, format), {
      initialProps: { format: formatterOf({}) },
    });

    expect(result.current.itemName).toBe("2 tablespoon Öl");

    rerender({ format: formatterOf({ tablespoon: "EL" }) });

    expect(result.current.itemName).toBe("2 EL Öl");
    expect(result.current.startText).toBe("2 EL Öl");

    result.current.save(result.current.itemName, null, undefined, null);
    expect(mutations.updateGrocery).not.toHaveBeenCalled();
  });

  it("never overwrites typed text, and saves it", () => {
    const { result, rerender } = renderHook(({ format }) => useGroceryEdit(oil, null, format), {
      initialProps: { format: formatterOf({}) },
    });

    act(() => result.current.setItemName("3 EL Öl"));
    rerender({ format: formatterOf({ tablespoon: "EL" }) });

    expect(result.current.itemName).toBe("3 EL Öl");

    result.current.save(result.current.itemName, null, undefined, null);
    expect(mutations.updateGrocery).toHaveBeenCalledExactlyOnceWith(
      "g1",
      "3 EL Öl",
      undefined,
      null
    );
  });

  it("starts on the grocery's own repeat", () => {
    const repeating = {
      id: "r1",
      recurrenceRule: "week",
      recurrenceInterval: 1,
      recurrenceWeekday: 1,
    } as unknown as RecurringGroceryDto;

    expect(
      renderHook(() => useGroceryEdit(milk, repeating, asId)).result.current.confirmedPattern
    ).toEqual(weekly);
  });
});

describe("useDeleteGrocery", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deletes a repeat two lines share once", () => {
    const other = { id: "g2" } as unknown as GroceryDto;

    renderHook(() => useDeleteGrocery()).result.current([
      { grocery, recurring },
      { grocery: other, recurring },
    ]);
    expect(mutations.deleteRecurringGrocery).toHaveBeenCalledExactlyOnceWith("r1");
    expect(mutations.deleteGroceries).not.toHaveBeenCalled();
  });
});
