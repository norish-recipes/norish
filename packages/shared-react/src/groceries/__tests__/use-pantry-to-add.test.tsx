/** The "to add" list: rows from typing, scanning and speaking, held until Save. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantryToAdd } from "../use-pantry-to-add";

const server = vi.hoisted(() => ({ add: vi.fn(), read: vi.fn() }));

vi.mock("../../trpc", () => ({
  useTRPCClient: () => ({ pantry: { readBarcode: { query: server.read } } }),
}));
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient: server.add }),
}));

// A valid EAN-13 and another.
const MILK = "5449000000996";
const OIL = "4006381333931";
const ONION = { ingredientId: "i-onion", name: "onion", localeNames: {} };

const answer = (amount: number | null, unit: string | null, food: unknown = ONION) => ({
  food,
  amount,
  unit,
});

function list() {
  return renderHook(() => usePantryToAdd("en", BASE_SPELLING_RULES));
}

/** Lets a lookup's answer land. */
const settle = () => act(() => Promise.resolve());

describe("usePantryToAdd", () => {
  beforeEach(() => {
    server.add.mockReset();
    server.read.mockReset();
  });

  it("holds foods until Save adds each through the existing add, then empties", () => {
    const { result } = list();

    act(() => {
      result.current.add("pepper", { amount: 2, unit: "g" });
      result.current.add(ONION);
    });
    expect(server.add).not.toHaveBeenCalled();
    expect(result.current.canSave).toBe(true);

    let saved: ReturnType<typeof result.current.save> | undefined;

    act(() => {
      saved = result.current.save();
    });
    expect(saved).toEqual({ added: 2, left: false });
    expect(server.add).toHaveBeenCalledWith(
      "pepper",
      "pepper",
      { amount: 2, unit: "g", expiryDate: null },
      expect.objectContaining({ splitCommas: true, barcode: undefined })
    );
    expect(result.current.rows).toEqual([]);
    expect(result.current.canSave).toBe(false);
  });

  it("refuses an amount or a name the entry can't hold, as the field does", () => {
    const { result } = list();

    expect(result.current.add("salt", { amount: 1e12 })).toBe(false);
    expect(result.current.add("g")).toBe(false);
    expect(result.current.add("x".repeat(101))).toBe(false);
    expect(result.current.rows).toEqual([]);
  });

  it("edits and removes a row", () => {
    const { result } = list();

    act(() => void result.current.add("salt"));
    const { key } = result.current.rows[0]!;

    act(() => void result.current.edit(key, { amount: 3, unit: "g", expiryDate: "2026-12-20" }));
    expect(result.current.rows[0]).toMatchObject({
      amount: 3,
      unit: "g",
      expiryDate: "2026-12-20",
    });
    expect(result.current.edit(key, { amount: -1 })).toBe(false);
    act(() => result.current.remove(key));
    expect(result.current.rows).toEqual([]);
  });

  it("finds a tile's food on the list", () => {
    const { result } = list();

    act(() => void result.current.add(ONION));
    act(() => void result.current.add("Pepper"));
    expect(result.current.keyOf(ONION)).toBe(result.current.rows[0]!.key);
    expect(result.current.keyOf("pepper")).toBe(result.current.rows[1]!.key);
    expect(result.current.keyOf("salt")).toBeNull();
  });

  describe("scanning", () => {
    it("shows a row looking until the answer fills in the food and one pack's size", async () => {
      server.read.mockResolvedValue(answer(1, "l"));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ status: "looking", code: MILK, packs: 1 });
      expect(result.current.canSave).toBe(false);
      await settle();
      expect(result.current.rows[0]).toMatchObject({
        status: "food",
        food: ONION,
        packs: 1,
        size: { amount: 1, unit: "l" },
        amount: 1,
        unit: "l",
      });
    });

    it("adds a pack to the row of a code, also while it looks, and counts them when it answers", async () => {
      server.read.mockResolvedValue(answer(0.5, "l"));
      const { result } = list();

      act(() => {
        result.current.scan(MILK);
        result.current.scan(MILK);
      });
      expect(result.current.rows).toHaveLength(1);
      expect(server.read).toHaveBeenCalledTimes(1);
      await settle();
      expect(result.current.rows[0]).toMatchObject({ packs: 2, amount: 1, unit: "l" });
      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ packs: 3, amount: 1.5 });
    });

    it("adds a pack's size to an amount set by hand, which no longer counts packs", async () => {
      server.read.mockResolvedValue(answer(1, "l"));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      await settle();
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 5 }));
      expect(result.current.rows[0]).toMatchObject({ amount: 5, packs: null });
      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ amount: 6, packs: null });
    });

    it("counts a pack of unknown size as 1", async () => {
      server.read.mockResolvedValue(answer(null, null));
      const { result } = list();

      act(() => void result.current.scan(OIL));
      await settle();
      act(() => void result.current.scan(OIL));
      expect(result.current.rows[0]).toMatchObject({ size: null, packs: 2, amount: 2 });
    });

    it("adds nothing for a text that is no barcode", () => {
      const { result } = list();

      expect(result.current.scan("1234567890123")).toBe(false);
      expect(result.current.rows).toEqual([]);
      expect(server.read).not.toHaveBeenCalled();
    });

    it("asks for the food on no answer, no food or a failed request, and Save keeps the row", async () => {
      server.read
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(answer(1, "l", null))
        .mockRejectedValueOnce(new Error("offline"));
      const { result } = list();

      act(() => {
        result.current.scan(MILK);
        result.current.scan(OIL);
        result.current.scan("96385074");
        result.current.add("salt");
      });
      await settle();
      expect(result.current.rows.map((row) => row.status)).toEqual([
        "asking",
        "asking",
        "asking",
        "food",
      ]);

      let saved: ReturnType<typeof result.current.save> | undefined;

      act(() => {
        saved = result.current.save();
      });
      expect(saved).toEqual({ added: 1, left: true });
      expect(result.current.rows).toHaveLength(3);
    });

    it("ignores an answer after its row was removed or a food was chosen by hand", async () => {
      let answerFor: (value: unknown) => void = () => {};

      server.read.mockReturnValue(new Promise((resolve) => (answerFor = resolve)));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      act(() => void result.current.edit(result.current.rows[0]!.key, { food: "oat milk" }));
      await act(async () => answerFor(answer(1, "l")));
      expect(result.current.rows[0]).toMatchObject({
        status: "food",
        food: "oat milk",
        size: null,
      });

      act(() => result.current.remove(result.current.rows[0]!.key));
      act(() => void result.current.scan(OIL));
      act(() => result.current.remove(result.current.rows[0]!.key));
      await act(async () => answerFor(answer(1, "l")));
      expect(result.current.rows).toEqual([]);
    });

    it("saves a row with its code and the size only where the member gave the first", async () => {
      const { result } = list();
      const saveAfter = async (
        reply: unknown,
        change: Parameters<typeof result.current.edit>[1]
      ) => {
        server.read.mockResolvedValueOnce(reply);
        act(() => void result.current.scan(MILK));
        await settle();
        if (change) act(() => void result.current.edit(result.current.rows[0]!.key, change));
        act(() => void result.current.save());
      };

      await saveAfter(answer(null, null), { amount: 1, unit: "l" });
      expect(server.add.mock.lastCall?.[3].barcode).toEqual({
        code: MILK,
        size: { amount: 1, unit: "l" },
      });
      await saveAfter(answer(1, "l"), { amount: 2, unit: "l" });
      expect(server.add.mock.lastCall?.[3].barcode).toEqual({ code: MILK });
      await saveAfter(answer(null, null), undefined);
      expect(server.add.mock.lastCall?.[3].barcode).toEqual({ code: MILK });
    });

    it("sends no size for a row of several packs", async () => {
      server.read.mockResolvedValue(answer(null, null));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      await settle();
      act(() => void result.current.scan(MILK));
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 3, unit: "l" }));
      act(() => void result.current.save());
      expect(server.add.mock.lastCall?.[3].barcode).toEqual({ code: MILK });
    });
  });

  describe("a spoken phrase's group", () => {
    const rows = (...names: string[]) => names.map((food) => ({ food }));
    const foods = (result: { current: ReturnType<typeof usePantryToAdd> }) =>
      result.current.rows.map((row) => (row.status === "food" ? row.food : row.status));

    it("is replaced whole, in its place, under stable keys", () => {
      const { result } = list();

      act(() => void result.current.add("first"));
      act(() => result.current.replaceGroup("a", rows("milk", "egg")));
      act(() => void result.current.add("last"));
      const keys = result.current.rows.map((row) => row.key);

      act(() =>
        result.current.replaceGroup("a", [{ food: "oat milk", amount: 2 }, ...rows("eggs", "salt")])
      );
      expect(foods(result)).toEqual(["first", "oat milk", "eggs", "salt", "last"]);
      expect(result.current.rows.slice(1, 3).map((row) => row.key)).toEqual(keys.slice(1, 3));
      act(() => result.current.replaceGroup("a", rows("oat milk")));
      expect(foods(result)).toEqual(["first", "oat milk", "last"]);
    });

    it("leaves a row the member edited, and one they removed, as theirs", () => {
      const { result } = list();

      act(() => result.current.replaceGroup("a", rows("milk", "egg", "salt")));
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 9 }));
      act(() => result.current.remove(result.current.rows[1]!.key));
      act(() => result.current.replaceGroup("a", rows("oat milk", "eggs", "salty")));
      expect(foods(result)).toEqual(["milk", "salty"]);
      expect(result.current.rows[0]).toMatchObject({ amount: 9 });
      act(() => result.current.replaceGroup("a", []));
      expect(foods(result)).toEqual(["milk"]);
    });
  });
});
