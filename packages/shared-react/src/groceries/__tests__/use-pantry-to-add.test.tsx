/** The "to add" list: rows from typing, scanning and speaking, held until Save. */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { householdQueryKey } from "../../offline/household";
import { usePantryToAdd } from "../use-pantry-to-add";

const server = vi.hoisted(() => ({ add: vi.fn(), read: vi.fn() }));

vi.mock("../../trpc", async () => {
  const { householdQueryKey: key } = await import("../../offline/household");

  return {
    useTRPCClient: () => ({ pantry: { readBarcode: { query: server.read } } }),
    useTRPC: () => ({
      households: { get: { queryOptions: () => ({ queryKey: key(), enabled: false }) } },
    }),
  };
});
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

const inHousehold = (client: QueryClient, id: string) =>
  client.setQueryData(householdQueryKey(), { household: { id, users: [] } });

function list() {
  const client = new QueryClient();

  inHousehold(client, "a");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  return { client, ...renderHook(() => usePantryToAdd("en", BASE_SPELLING_RULES), { wrapper }) };
}

/** A lookup whose answer lands when the test says. */
function heldAnswer() {
  let answerFor: (value: unknown) => void = () => {};

  server.read.mockReturnValueOnce(new Promise((resolve) => (answerFor = resolve)));

  return (value: unknown) => act(async () => answerFor(value));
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
      expect.objectContaining({ oneFood: true, barcode: undefined })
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

  it("finds a tile's food on the list, picked or typed by name", () => {
    const { result } = list();

    act(() => void result.current.add(ONION));
    act(() => void result.current.add("Pepper"));
    expect(result.current.rowOf(ONION)).toBe(result.current.rows[0]);
    expect(result.current.rowOf("pepper")).toBe(result.current.rows[1]);
    expect(result.current.rowOf("salt")).toBeUndefined();
  });

  it("finds a picked food typed by name, and a typed food picked", () => {
    const { result } = list();

    act(() => void result.current.add("onions"));
    expect(result.current.rowOf(ONION)).toBe(result.current.rows[0]);
    act(() => result.current.remove(result.current.rows[0]!.key));
    act(() => void result.current.add(ONION));
    expect(result.current.rowOf("onion")).toBe(result.current.rows[0]);
  });

  it("belongs to the household it was made in: a switch empties it and drops a late answer", async () => {
    server.read.mockResolvedValue(answer(1, "l"));
    const reply = heldAnswer();
    const { result, client } = list();

    act(() => {
      result.current.add("salt");
      result.current.scan(MILK);
      result.current.scan(OIL, { hold: true });
    });
    // The query cache tells its readers on a timeout.
    await act(async () => {
      inHousehold(client, "b");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.rows).toEqual([]);
    expect(result.current.held).toBeNull();
    act(() => void result.current.add("pepper"));
    await reply(answer(1, "l"));
    expect(result.current.rows).toHaveLength(1);
    expect(result.current.rows[0]).toMatchObject({ food: "pepper" });
    act(() => void result.current.save());
    expect(server.add).toHaveBeenCalledTimes(1);
  });

  it("saves nothing of another household's list, before the switch has emptied it", () => {
    const { result, client } = list();

    act(() => void result.current.add("milk"));
    let saved: ReturnType<typeof result.current.save> | undefined;

    act(() => {
      inHousehold(client, "b");
      saved = result.current.save();
    });
    expect(server.add).not.toHaveBeenCalled();
    expect(saved).toEqual({ added: 0, left: false });
  });

  describe("scanning", () => {
    it("shows a row looking until the answer fills in the food and one pack's size", async () => {
      server.read.mockResolvedValue(answer(1, "l"));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ status: "looking", code: MILK, scans: 1 });
      expect(result.current.canSave).toBe(false);
      await settle();
      expect(result.current.rows[0]).toMatchObject({
        status: "food",
        food: ONION,
        scans: 1,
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
      expect(result.current.rows[0]).toMatchObject({ scans: 2, amount: 1, unit: "l" });
      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ scans: 3, amount: 1.5 });
    });

    it("adds a pack's size to an amount set by hand, which no longer counts packs", async () => {
      server.read.mockResolvedValue(answer(1, "l"));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      await settle();
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 5 }));
      expect(result.current.rows[0]).toMatchObject({ amount: 5, counted: false });
      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ amount: 6, counted: false });
    });

    it("counts a pack of unknown size as 1", async () => {
      server.read.mockResolvedValue(answer(null, null));
      const { result } = list();

      act(() => void result.current.scan(OIL));
      await settle();
      act(() => void result.current.scan(OIL));
      expect(result.current.rows[0]).toMatchObject({ size: null, scans: 2, amount: 2 });
    });

    it("adds nothing for a text that is no barcode", () => {
      const { result } = list();

      expect(result.current.scan("1234567890123")).toBeNull();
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

    it("asks, as a row with no size, where the answer is too much for the packs counted", async () => {
      const reply = heldAnswer();
      const { result } = list();

      act(() => {
        result.current.scan(MILK);
        result.current.scan(MILK);
      });
      await reply(answer(6_000_000, "kg"));
      expect(result.current.rows).toMatchObject([
        { status: "asking", scans: 2, size: null, amount: 2, unit: null, waiting: false },
      ]);
      expect(result.current.canSave).toBe(false);
    });

    it("ignores an answer after its row was removed", async () => {
      const reply = heldAnswer();
      const { result } = list();

      act(() => void result.current.scan(MILK));
      act(() => result.current.remove(result.current.rows[0]!.key));
      await reply(answer(1, "l"));
      expect(result.current.rows).toEqual([]);
    });

    it("keeps a food chosen while it looks, and still takes the code's size", async () => {
      const reply = heldAnswer();
      const { result } = list();

      act(() => void result.current.scan(MILK));
      act(() => void result.current.edit(result.current.rows[0]!.key, { food: "oat milk" }));
      await reply(answer(1, "l"));
      expect(result.current.rows[0]).toMatchObject({
        status: "food",
        food: "oat milk",
        size: { amount: 1, unit: "l" },
        amount: 1,
        unit: "l",
      });
    });

    it("leaves a food chosen while it looks off Save until the answer gives its size", async () => {
      const reply = heldAnswer();
      const fails = heldAnswer();
      const { result } = list();

      act(() => void result.current.scan(MILK));
      act(() => void result.current.edit(result.current.rows[0]!.key, { food: "oat milk" }));
      expect(result.current.canSave).toBe(false);
      let saved: ReturnType<typeof result.current.save> | undefined;

      act(() => void (saved = result.current.save()));
      expect(saved).toEqual({ added: 0, left: true });
      await reply(answer(1, "l"));
      expect(result.current.canSave).toBe(true);

      act(() => void result.current.scan(OIL));
      act(() => void result.current.edit(result.current.rows[1]!.key, { food: "olive oil" }));
      await fails(Promise.reject(new Error("offline")));
      act(() => void (saved = result.current.save()));
      expect(saved).toEqual({ added: 2, left: false });
      expect(server.add.mock.calls[0]?.[2]).toMatchObject({ amount: 1, unit: "l" });
    });

    it("keeps an amount the member set while it looked over the code's size", async () => {
      const reply = heldAnswer();
      const { result } = list();

      act(() => void result.current.scan(MILK));
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 3, unit: "l" }));
      await reply(answer(1, "l"));
      expect(result.current.rows[0]).toMatchObject({ amount: 3, size: { amount: 1, unit: "l" } });
      act(() => void result.current.save());
      expect(server.add.mock.lastCall?.[3].barcode).toEqual({ code: MILK });
    });

    it("takes an amount set on one pack of no known size as the pack's size", async () => {
      server.read.mockResolvedValue(answer(null, null));
      const { result } = list();

      act(() => void result.current.scan(MILK));
      await settle();
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 400, unit: "g" }));
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 500 }));
      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ amount: 1000, unit: "g" });
      act(() => void result.current.save());
      expect(server.add.mock.lastCall?.[3].barcode).toEqual({
        code: MILK,
        size: { amount: 500, unit: "g" },
      });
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

  describe("one scan held off the list", () => {
    it("is looked up and edited, and only put puts it on the list", async () => {
      server.read.mockResolvedValue(answer(1, "l"));
      const { result } = list();

      act(() => void result.current.scan(MILK, { hold: true }));
      expect(result.current.rows).toEqual([]);
      expect(result.current.held).toMatchObject({ status: "looking", code: MILK });
      await settle();
      act(() => void result.current.edit(result.current.held!.key, { expiryDate: "2026-12-20" }));
      act(() => result.current.put());
      expect(result.current.held).toBeNull();
      expect(result.current.rows[0]).toMatchObject({
        food: ONION,
        amount: 1,
        unit: "l",
        expiryDate: "2026-12-20",
      });

      act(() => void result.current.scan(MILK, { hold: true }));
      await settle();
      act(() => result.current.put());
      expect(result.current.rows).toHaveLength(2);
      act(() => void result.current.scan(MILK));
      expect(result.current.rows[0]).toMatchObject({ scans: 2, amount: 2 });

      act(() => void result.current.add("salt", {}, { hold: true }));
      act(() => result.current.drop());
      expect(result.current.held).toBeNull();
      expect(result.current.rows).toHaveLength(2);
    });
  });

  describe("a spoken phrase's group", () => {
    const rows = (...names: string[]) => names.map((food) => ({ food }));
    const foods = (result: { current: ReturnType<typeof usePantryToAdd> }) =>
      result.current.rows.map((row) => (row.status === "food" ? row.food : row.status));
    const group = (result: { current: ReturnType<typeof usePantryToAdd> }) => {
      let id = "";

      act(() => void (id = result.current.startGroup()));

      return id;
    };

    it("changes nothing for a group the list does not know, as after a household switch", async () => {
      const { result, client } = list();
      const a = group(result);

      act(() => result.current.replaceGroup("unknown", rows("milk")));
      expect(result.current.rows).toEqual([]);
      await act(async () => {
        inHousehold(client, "b");
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      act(() => result.current.replaceGroup(a, rows("milk")));
      expect(result.current.rows).toEqual([]);
    });

    it("is replaced whole, in its place, under stable keys", () => {
      const { result } = list();
      const a = group(result);

      act(() => void result.current.add("first"));
      act(() => result.current.replaceGroup(a, rows("milk", "egg")));
      act(() => void result.current.add("last"));
      const keys = result.current.rows.map((row) => row.key);

      act(() =>
        result.current.replaceGroup(a, [{ food: "oat milk", amount: 2 }, ...rows("eggs", "salt")])
      );
      expect(foods(result)).toEqual(["first", "oat milk", "eggs", "salt", "last"]);
      // The same food keeps its row, another gets its own.
      expect(result.current.rows[2]!.key).toBe(keys[2]);
      expect(keys).not.toContain(result.current.rows[1]!.key);
      act(() => result.current.replaceGroup(a, rows("oat milk")));
      expect(foods(result)).toEqual(["first", "oat milk", "last"]);
    });

    it("leaves a row the member removed gone, and an opened row as it is", () => {
      const { result } = list();
      const a = group(result);

      act(() => result.current.replaceGroup(a, rows("milk", "egg", "salt")));
      act(() => result.current.remove(result.current.rows[1]!.key));
      act(() => result.current.replaceGroup(a, rows("oat milk", "eggs", "salty")));
      expect(foods(result)).toEqual(["oat milk", "salty"]);
      act(() => void result.current.edit(result.current.rows[0]!.key, { amount: 2 }));
      act(() => result.current.replaceGroup(a, []));
      expect(foods(result)).toEqual(["oat milk"]);
      act(() =>
        result.current.replaceGroup(a, [...rows("oat milk", "eggs"), { food: "bread", amount: 1 }])
      );
      expect(result.current.rows).toMatchObject([
        { food: "oat milk", amount: 2 },
        { food: "bread", amount: 1 },
      ]);
    });

    it.each([
      [["eggs"], 0, ["bread"], ["eggs", "bread"]],
      [
        ["milk", "rice"],
        1,
        ["milk", "eggs", "basmati rice"],
        ["rice", "milk", "eggs", "basmati rice"],
      ],
    ])(
      "gives a food that isn't the opened one its own row: %j, %i, %j",
      (first, opened, now, all) => {
        const { result } = list();
        const a = group(result);

        act(() => result.current.replaceGroup(a, rows(...first)));
        act(() => void result.current.edit(result.current.rows[opened]!.key, {}));
        act(() => result.current.replaceGroup(a, rows(...now)));
        expect(foods(result)).toEqual(all);
      }
    );

    it.each<["remove" | "save" | "edit", string[], string[], string[]]>([
      ["remove", ["eggs"], ["eggs", "bread"], ["bread"]],
      ["remove", ["eggs"], ["bread"], ["bread"]],
      ["save", ["eggs"], ["bread"], ["bread"]],
      ["save", ["milk", "rice"], ["milk", "eggs", "basmati rice"], ["eggs", "basmati rice"]],
      ["edit", ["eggs"], ["bread", "eggs"], ["bread", "eggs"]],
    ])("after %s of %j, a reading of %j loses no other food", (how, first, now, all) => {
      const { result } = list();
      const a = group(result);

      act(() => result.current.replaceGroup(a, rows(...first)));
      act(() => {
        const { key } = result.current.rows[0]!;

        if (how === "save") result.current.save();
        else if (how === "remove") result.current.remove(key);
        else result.current.edit(key, {});
      });
      act(() => result.current.replaceGroup(a, rows(...now)));
      expect(foods(result)).toEqual(all);
    });

    it("matches a reading's foods by what was heard, in the order said", () => {
      const { result } = list();
      const a = group(result);

      act(() => result.current.replaceGroup(a, rows("milk", "eggs")));
      const eggs = result.current.rows[1]!.key;

      act(() => result.current.remove(result.current.rows[0]!.key));
      act(() => result.current.replaceGroup(a, rows("eggs", "milk")));
      expect(foods(result)).toEqual(["eggs"]);
      expect(result.current.rows[0]!.key).toBe(eggs);
    });

    it("puts a phrase's rows where it was said, also when they come after the next one's", () => {
      const { result } = list();
      const [a, b, c] = [group(result), group(result), group(result)];

      act(() => void result.current.add("typed"));
      act(() => result.current.replaceGroup(b, rows("rice")));
      act(() => result.current.replaceGroup(a, rows("milk")));
      act(() => result.current.replaceGroup(c, rows("bread")));
      expect(foods(result)).toEqual(["typed", "milk", "rice", "bread"]);
      act(() => result.current.replaceGroup(b, []));
      act(() => result.current.replaceGroup(b, rows("rice")));
      expect(foods(result)).toEqual(["typed", "milk", "rice", "bread"]);
    });

    it("keeps one of a food named twice once the other is removed", () => {
      const { result } = list();
      const a = group(result);
      const twice = [
        { food: "milk", amount: 1, unit: "l" },
        { food: "milk", amount: 2, unit: "l" },
      ];

      act(() => result.current.replaceGroup(a, twice));
      act(() => result.current.remove(result.current.rows[0]!.key));
      act(() => result.current.replaceGroup(a, twice));
      expect(result.current.rows).toHaveLength(1);
      expect(result.current.rows[0]).toMatchObject({ food: "milk", amount: 2 });
    });

    it("keeps the row left of a food named twice once a reading names it once", () => {
      const { result } = list();
      const a = group(result);

      act(() => result.current.replaceGroup(a, [...rows("eggs"), { food: "eggs", amount: 6 }]));
      act(() => result.current.remove(result.current.rows[0]!.key));
      const left = result.current.rows[0]!.key;

      act(() => result.current.replaceGroup(a, rows("eggs", "milk")));
      expect(foods(result)).toEqual(["eggs", "milk"]);
      expect(result.current.rows[0]!.key).toBe(left);
    });

    it.each(["remove", "open"] as const)(
      "takes the mention with its own amount for a row settled (%s) of a food named twice",
      (how) => {
        const { result } = list();
        const a = group(result);
        const twice = [...rows("eggs"), { food: "eggs", amount: 6 }];

        act(() => result.current.replaceGroup(a, twice));
        const [plain, six] = result.current.rows.map((row) => row.key);

        if (how === "remove") act(() => result.current.remove(six!));
        else act(() => void result.current.edit(six!, { amount: 8 }));
        act(() => result.current.replaceGroup(a, [...twice, ...rows("milk")]));
        expect(result.current.rows.map(({ key, amount }) => [key, amount])).toEqual(
          expect.arrayContaining([[plain, null], ...(how === "remove" ? [] : [[six, 8]])])
        );
        expect(result.current.rows).toHaveLength(how === "remove" ? 2 : 3);
      }
    );

    it("does not bring back rows that were saved", () => {
      const { result } = list();
      const a = group(result);

      act(() => result.current.replaceGroup(a, rows("milk", "eggs")));
      act(() => void result.current.save());
      act(() => result.current.replaceGroup(a, rows("milk", "eggs", "bread")));
      expect(foods(result)).toEqual(["bread"]);
    });
  });
});
