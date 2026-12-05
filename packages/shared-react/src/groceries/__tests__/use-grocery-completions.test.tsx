import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import units from "@norish/config/units.default.json";
import { useGroceryCompletions } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { createMockGroceriesData, createMockGrocery } from "./test-utils";

const fetchNames = vi.hoisted(() => vi.fn());

vi.mock("../../reader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../reader")>()),
  useSavedLocale: () => null,
}));
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    groceries: {
      names: {
        queryOptions: () => ({ queryKey: ["groceries", "names"], queryFn: fetchNames }),
      },
      list: {
        queryOptions: () => ({ queryKey: ["groceries", "list"], queryFn: async () => ({}) }),
      },
    },
  }),
}));
vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units }) }));

function client(names: string[], listed: Array<[string, boolean]> = []) {
  const queryClient = createTestQueryClient();

  fetchNames.mockReset().mockResolvedValue(names);
  queryClient.setQueryData(["groceries", "names"], names);
  queryClient.setQueryData(
    ["groceries", "list"],
    createMockGroceriesData(
      listed.map(([name, isDone]) => createMockGrocery({ name, isDone })),
      []
    )
  );

  return queryClient;
}

function complete(raw: string, names: string[], listed: Array<[string, boolean]> = []) {
  return renderHook(() => useGroceryCompletions(raw), {
    wrapper: createTestWrapper(client(names, listed)),
  }).result.current;
}

function typing(names: string[]) {
  const queryClient = client(names);
  const view = renderHook(({ raw }) => useGroceryCompletions(raw), {
    initialProps: { raw: "" },
    wrapper: createTestWrapper(queryClient),
  });

  return { queryClient, ...view };
}

afterEach(() => onlineManager.setOnline(true));

describe("useGroceryCompletions", () => {
  it("fills the whole field, keeping the typed amount", () => {
    const { offered, ghost } = complete("2 mi", ["Milk"]);

    expect(offered).toEqual([{ text: "Milk", fill: "2 milk" }]);
    expect(ghost).toEqual({ text: "Milk", fill: "2 milk" });
  });

  it("keeps the typed casing, the ghost fill being the field text plus a suffix", () => {
    const { ghost } = complete("2 Mi", ["milk"]);

    expect(ghost).toEqual({ text: "milk", fill: "2 Milk" });
    expect(ghost!.fill.startsWith("2 Mi")).toBe(true);
  });

  it("keeps an amount with a unit", () => {
    expect(complete("2 l mi", ["Milk"]).ghost).toEqual({ text: "Milk", fill: "2 l milk" });
  });

  it("reads an x glued to the amount as a multiplier sign", () => {
    const milk = { text: "Milk", fill: "2x milk" };

    expect(complete("2x mi", ["Milk", "Xmas cake"])).toEqual({ offered: [milk], ghost: milk });
  });

  it("offers nothing while the field holds only an amount", () => {
    expect(complete("2", ["2 % milk", "Milk"])).toEqual({ offered: [], ghost: null });
  });

  it("offers nothing for an empty name", () => {
    expect(complete("", ["Milk"])).toEqual({ offered: [], ghost: null });
    expect(complete("  ", ["Milk"])).toEqual({ offered: [], ghost: null });
  });

  it("offers a name on the list, open or done, as well as an archived one", () => {
    const { offered } = complete(
      "b",
      ["Bread", "Butter", "Beans"],
      [
        ["bread", false],
        ["Butter", true],
      ]
    );

    expect(offered.map(({ text }) => text)).toEqual(["Bread", "Butter", "Beans"]);
  });

  it("offers nothing for text the parser normalised, and keeps what was typed", () => {
    expect(complete("2 2,5% mi", ["2.5% milk", "Milk"])).toEqual({ offered: [], ghost: null });
  });

  it("starts every fill with the text as typed", () => {
    const names = ["Milk", "Oat milk", "Mint"];

    for (const [raw, amount] of [
      ["mi", ""],
      ["2 mi", "2 "],
      ["2 Mi", "2 "],
      ["2 l mi", "2 l "],
      ["2  mi ", "2  "],
      ["2 mi milk", "2 "],
    ]) {
      const { offered, ghost } = complete(raw!, names);

      for (const { fill } of offered) expect(fill.startsWith(amount!)).toBe(true);
      if (ghost) expect(ghost.fill.startsWith(raw!)).toBe(true);
    }
  });

  describe("reading the names", () => {
    it("reads once when a name is started, not per letter, and again after clearing", async () => {
      const { rerender } = typing(["Milk"]);
      const type = async (raw: string) => {
        rerender({ raw });
        await act(() => Promise.resolve());
      };

      await type("");
      await type("2");
      expect(fetchNames).not.toHaveBeenCalled();

      await type("2 m");
      await waitFor(() => expect(fetchNames).toHaveBeenCalledTimes(1));
      await type("2 mi");
      await type("2 mil");
      expect(fetchNames).toHaveBeenCalledTimes(1);

      await type("");
      await type("m");
      await waitFor(() => expect(fetchNames).toHaveBeenCalledTimes(2));
    });

    it("reads on mount when the field already holds a name", async () => {
      const queryClient = client(["Milk"]);

      renderHook(() => useGroceryCompletions("mi"), { wrapper: createTestWrapper(queryClient) });

      await waitFor(() => expect(fetchNames).toHaveBeenCalledTimes(1));
    });

    it("is not read by a tick, an add or any list change while no name is typed", async () => {
      const { queryClient } = typing(["Milk"]);

      await act(async () => {
        queryClient.setQueryData(
          ["groceries", "list"],
          createMockGroceriesData([createMockGrocery({ name: "Bread", isDone: true })], [])
        );
        await queryClient.invalidateQueries({ queryKey: ["groceries", "list"] });
      });

      expect(fetchNames).not.toHaveBeenCalled();
    });

    it("answers from the cached names offline", () => {
      onlineManager.setOnline(false);

      expect(complete("mi", ["Milk"]).ghost).toEqual({ text: "Milk", fill: "milk" });
    });
  });
});
