// @vitest-environment jsdom
/** The Groceries "to add" list: names, amounts and a Store each, added together on Add. */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto } from "@norish/shared/contracts";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { householdQueryKey } from "../../offline/household";
import { useGroceriesToAdd } from "../use-groceries-to-add";
import { createMockGrocery } from "./test-utils";

const server = vi.hoisted(() => ({
  addGroceries: vi.fn(),
  foodStores: vi.fn(),
  groceries: [] as unknown[],
}));

vi.mock("../../trpc", async () => {
  const { householdQueryKey: key } = await import("../../offline/household");

  return {
    useTRPCClient: () => ({}),
    useTRPC: () => ({
      households: { get: { queryOptions: () => ({ queryKey: key(), enabled: false }) } },
      stores: {
        foodStores: {
          queryOptions: () => ({
            queryKey: ["foodStores"],
            queryFn: server.foodStores,
            retry: false,
          }),
        },
      },
    }),
  };
});
vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({
    units: { liter: { short: [], plural: [], alternates: ["l", "liter"] } },
  }),
}));
vi.mock("../use-stores-query", () => ({
  useStoresQuery: () => ({
    stores: [
      { id: "s-market", name: "Market" },
      { id: "s-bakery", name: "Bakery" },
    ],
  }),
}));
vi.mock("../use-groceries-query", () => ({
  useGroceriesQuery: () => ({ groceries: server.groceries }),
}));
vi.mock("../use-groceries-mutations", async (original) => ({
  ...(await original<object>()),
  useGroceriesMutations: () => ({ addGroceries: server.addGroceries }),
}));

const said = (
  food: string,
  stock: { amount?: number; unit?: string; expiryDate?: string } = {}
) => ({
  food,
  ...stock,
});
const formatUnit = (unit: string) => (unit === "liter" ? "l" : unit);

async function list() {
  const client = new QueryClient();

  client.setQueryData(householdQueryKey(), { household: { id: "a", users: [] } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useGroceriesToAdd(), { wrapper });

  await waitFor(() => expect(client.isFetching()).toBe(0));
  const { result } = view;

  return {
    now: () => result.current,
    say: (...drafts: ReturnType<typeof said>[]) => {
      let group = "";

      act(() => {
        group = result.current.startGroup();
        result.current.replaceGroup(group, drafts);
      });

      return group;
    },
    row: (name: string) => result.current.lines.find((line) => line.name === name)!,
    shown: () => result.current.lines.map(({ name, store }) => [name, store?.name ?? null]),
  };
}

describe("useGroceriesToAdd", () => {
  beforeEach(() => {
    server.addGroceries.mockReset();
    server.foodStores.mockReset().mockResolvedValue([
      { ingredientId: "i-milk", storeId: "s-market", name: "melk", localeNames: { en: "milk" } },
      { ingredientId: "i-bread", storeId: "s-gone", name: "bread", localeNames: {} },
    ]);
    server.groceries = [];
  });

  it("fills in the Store a food went to before, in any language, and leaves the rest without", async () => {
    const { say, shown } = await list();

    say(said("milk"), said("melk"), said("bread"), said("toilet paper"));
    expect(shown()).toEqual([
      ["milk", "Market"],
      ["melk", "Market"],
      // Its Store was deleted.
      ["bread", null],
      ["toilet paper", null],
    ]);
  });

  it("goes by the open line of that name first, never a done one", async () => {
    const line = (over: Partial<GroceryDto>) => createMockGrocery({ storeId: "s-bakery", ...over });

    server.groceries = [line({ name: "Milk" }), line({ name: "eggs", isDone: true })];
    const { say, shown } = await list();

    say(said("milk"), said("eggs"));
    expect(shown()).toEqual([
      ["milk", "Bakery"],
      ["eggs", null],
    ]);
  });

  it("works without the Stores from before, as on an older server", async () => {
    server.foodStores.mockRejectedValue(new Error("no such procedure"));
    const { say, shown } = await list();

    say(said("milk"));
    expect(shown()).toEqual([["milk", null]]);
  });

  it("keeps a Store given by hand through a newer reading, and null goes back to before", async () => {
    const { now, say, row, shown } = await list();
    const group = say(said("milk"));

    act(() => void now().setStore(row("milk").key, "s-bakery"));
    act(() => now().replaceGroup(group, [said("milk"), said("eggs")]));
    expect(shown()).toEqual([
      ["milk", "Bakery"],
      ["eggs", null],
    ]);
    act(() => void now().setStore(row("milk").key, null));
    expect(shown()[0]).toEqual(["milk", "Market"]);
  });

  it("holds no date said, and adds every row together, once", async () => {
    const { now, say } = await list();

    say(said("milk", { amount: 1, unit: "liter", expiryDate: "2026-12-31" }), said("eggs"));
    expect(now().rows.map((row) => row.expiryDate)).toEqual([null, null]);
    act(() => now().save());
    expect(server.addGroceries).toHaveBeenCalledExactlyOnceWith([
      { name: "milk", amount: 1, unit: "liter", storeId: "s-market" },
      { name: "eggs", amount: null, unit: null, storeId: null },
    ]);
    expect(now().lines).toEqual([]);
    act(() => now().save());
    expect(server.addGroceries).toHaveBeenCalledOnce();
  });

  it("corrects a row as text, and refuses one that names nothing", async () => {
    const { now, say, row } = await list();
    const group = say(said("mill", { amount: 1, unit: "liter" }));
    let text = "";

    act(() => void (text = now().open(row("mill"), formatUnit)));
    expect(text).toBe("1 l mill");
    // Opened, it is the member's.
    act(() => now().replaceGroup(group, [said("mill", { amount: 3 })]));
    expect(row("mill").amount).toBe(1);

    let done = true;

    act(() => void (done = now().correct(row("mill"), " ")));
    expect(done).toBe(false);
    act(() => void (done = now().correct(row("mill"), "2 l milk")));
    expect(done).toBe(true);
    expect(now().lines).toMatchObject([
      { name: "milk", amount: 2, unit: "liter", store: { name: "Market" } },
    ]);
  });
});
