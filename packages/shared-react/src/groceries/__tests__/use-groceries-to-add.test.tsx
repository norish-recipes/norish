// @vitest-environment jsdom
/** The Groceries "to add" list: names, amounts and a Store each, added together on Add. */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { householdQueryKey } from "../../offline/household";
import { useGroceriesToAdd } from "../use-groceries-to-add";

type Asked = Array<{ id: string; name: string; unit: string | null; storeId: string | null }>;

const server = vi.hoisted(() => ({
  addGroceries: vi.fn(),
  /** The Store its add would give a name, by name. */
  goesTo: {} as Record<string, string>,
  answers: vi.fn(),
}));

vi.mock("../../trpc", async () => {
  const { householdQueryKey: key } = await import("../../offline/household");

  return {
    useTRPCClient: () => ({}),
    useTRPC: () => ({
      households: { get: { queryOptions: () => ({ queryKey: key(), enabled: false }) } },
      speech: {
        groceryStores: {
          queryOptions: (asked: Asked) => ({
            queryKey: ["groceryStores", asked],
            queryFn: () => server.answers(asked),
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
vi.mock("../use-pantry-query", () => ({
  usePantryQuery: () => ({ items: [] }),
}));
vi.mock("../use-stores-query", () => ({
  useStoresQuery: () => ({
    stores: [
      { id: "s-market", name: "Market" },
      { id: "s-bakery", name: "Bakery" },
    ],
  }),
}));
vi.mock("../use-groceries-mutations", () => ({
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

  const { result } = view;
  const answered = () => waitFor(() => expect(client.isFetching()).toBe(0));

  return {
    now: () => result.current,
    answered,
    say: async (...drafts: ReturnType<typeof said>[]) => {
      let group = "";

      act(() => {
        group = result.current.startGroup();
        result.current.replaceGroup(group, drafts);
      });
      await answered();

      return group;
    },
    row: (name: string) => result.current.lines.find((line) => line.name === name)!,
    shown: () =>
      result.current.lines.map(({ name, store }) => [name, store === null ? null : store?.name]),
    add: async () => {
      act(() => result.current.add(null, () => {}));
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    },
  };
}

describe("useGroceriesToAdd", () => {
  beforeEach(() => {
    server.addGroceries.mockReset().mockResolvedValue(true);
    server.goesTo = { milk: "s-market" };
    server.answers.mockReset().mockImplementation(async (asked: Asked) =>
      asked.map((line) => ({
        ...line,
        storeId: line.storeId ?? server.goesTo[line.name] ?? null,
      }))
    );
  });

  it("shows the Store the server's add gives each row, none and not known apart", async () => {
    const { say, shown } = await list();

    server.goesTo.bread = "s-unknown";
    await say(said("milk"), said("oil"), said("bread"));
    expect(shown()).toEqual([
      ["milk", "Market"],
      ["oil", null],
      ["bread", undefined],
    ]);
  });

  it("knows no Store where the server doesn't answer, as offline or on an older one", async () => {
    server.answers.mockRejectedValue(new Error("no such procedure"));
    const { add, say, shown } = await list();

    await say(said("milk"));
    expect(shown()).toEqual([["milk", undefined]]);
    // It still adds, and the server decides.
    await add();
    expect(server.addGroceries).toHaveBeenCalledExactlyOnceWith([
      { name: "milk", amount: null, unit: null, storeId: null },
    ]);
  });

  it("keeps a row's Store while another's is asked, and drops it with its name", async () => {
    const { now, row, say, shown } = await list();

    await say(said("milk"));
    server.answers.mockReturnValue(new Promise(() => {}));
    act(() => {
      now().replaceGroup(now().startGroup(), [said("oil")]);
    });
    expect(shown()).toEqual([
      ["milk", "Market"],
      ["oil", undefined],
    ]);
    act(() => void now().correct(row("milk"), "bread"));
    expect(shown()[0]).toEqual(["bread", undefined]);
  });

  it("sends only a Store given by hand, never one the server chose", async () => {
    const { add, now, say, row, shown } = await list();
    const group = await say(said("milk"));

    act(() => now().replaceGroup(group, [said("milk"), said("eggs")]));
    act(() => void now().setStore(row("eggs").key, "s-bakery"));
    expect(shown()).toEqual([
      ["milk", "Market"],
      ["eggs", "Bakery"],
    ]);
    await add();
    expect(server.addGroceries.mock.calls.flat(2)).toEqual([
      { name: "milk", amount: null, unit: null, storeId: null },
      { name: "eggs", amount: null, unit: null, storeId: "s-bakery" },
    ]);
  });

  it("keeps a Store given by hand through a newer reading, and null leaves it to the server", async () => {
    const { answered, now, say, row, shown } = await list();
    const group = await say(said("milk"));

    act(() => void now().setStore(row("milk").key, "s-bakery"));
    act(() => now().replaceGroup(group, [said("milk"), said("eggs")]));
    await answered();
    expect(shown()).toEqual([
      ["milk", "Bakery"],
      ["eggs", null],
    ]);
    act(() => void now().setStore(row("milk").key, null));
    await answered();
    expect(shown()[0]).toEqual(["milk", "Market"]);
  });

  it("adds every row together, off the list from the press on", async () => {
    const { add, now, row, say } = await list();
    let accept = (_added: boolean) => {};

    server.addGroceries.mockReturnValue(new Promise((resolve) => (accept = resolve)));
    const group = await say(said("coconut milk"), said("milk", { amount: 1, unit: "liter" }));

    act(() => void now().setStore(row("coconut milk").key, "s-bakery"));
    await add();
    expect(server.addGroceries).toHaveBeenCalledExactlyOnceWith([
      { name: "coconut milk", amount: null, unit: null, storeId: "s-bakery" },
      { name: "milk", amount: 1, unit: "liter", storeId: null },
    ]);
    expect(now()).toMatchObject({ lines: [], canSave: false, adding: true });
    await add();
    // A later reading of the phrase brings back none of what is being added.
    act(() => now().replaceGroup(group, [said("coconut milk"), said("milk"), said("eggs")]));
    expect(server.addGroceries).toHaveBeenCalledOnce();
    await act(async () => accept(true));
    expect(now()).toMatchObject({ lines: [{ name: "eggs" }], adding: false });
  });

  it("puts the rows of a failed add back in their places", async () => {
    const { add, now, row, say, shown } = await list();
    let accept = (_added: boolean) => {};

    server.addGroceries.mockReturnValue(new Promise((resolve) => (accept = resolve)));
    await say(said("bread"), said("milk"));
    act(() => void now().setStore(row("bread").key, "s-bakery"));
    await add();
    await say(said("eggs"));
    await act(async () => accept(false));
    expect(shown().map(([name]) => name)).toEqual(["bread", "milk", "eggs"]);
    expect(row("bread").storeId).toBe("s-bakery");
    expect(now()).toMatchObject({ canSave: true, adding: false });
  });

  it("corrects a row as text, and refuses one that names nothing", async () => {
    const { answered, now, say, row } = await list();
    const group = await say(said("mill", { amount: 1, unit: "liter" }));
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
    await answered();
    expect(now().lines).toMatchObject([
      { name: "milk", amount: 2, unit: "liter", store: { name: "Market" } },
    ]);
  });

  it("fills the list from typed foods, each with its amount and unit", async () => {
    const { add, answered, now } = await list();

    act(() => now().fill(now().read("1,5 l milk, 2 onions, bin bags")));
    await answered();

    expect(now().lines.map(({ name, amount, unit }) => [name, amount, unit])).toEqual([
      ["milk", 1.5, "liter"],
      ["onions", 2, null],
      ["bin bags", null, null],
    ]);
    await add();
    expect(server.addGroceries).toHaveBeenCalledWith(
      expect.arrayContaining([{ name: "milk", amount: 1.5, unit: "liter", storeId: null }])
    );
  });

  it("holds whatever a typed grocery holds: a long name, or only a number", async () => {
    const { add, answered, now } = await list();
    const long = "x".repeat(101);

    act(() => now().fill(["milk", long, "123"]));
    await answered();

    expect(now().lines.map((line) => line.name)).toEqual(["milk", long, "123"]);
    // The server is asked no name over its limit, which would refuse the whole question.
    expect(server.answers.mock.calls.at(-1)![0].map((one: Asked[number]) => one.name)).toEqual([
      "milk",
      "123",
    ]);
    act(() => void now().correct(now().lines[1]!, `2 ${long}`));
    await add();
    expect(server.addGroceries.mock.calls[0]![0]).toEqual([
      { name: "milk", amount: null, unit: null, storeId: null },
      { name: long, amount: 2, unit: null, storeId: null },
      { name: "123", amount: null, unit: null, storeId: null },
    ]);
  });

  it("sends an amount no grocery holds apart, so its refusal takes no other row with it", async () => {
    server.addGroceries.mockImplementation(async (rows: Array<{ amount: number | null }>) =>
      rows.every(({ amount }) => (amount ?? 0) < 1e7)
    );
    const { add, answered, now } = await list();

    act(() => now().fill(["100000000 l flour", "milk"]));
    await answered();
    await add();
    expect(server.addGroceries.mock.calls.map(([rows]) => rows)).toEqual([
      [{ name: "milk", amount: null, unit: null, storeId: null }],
      [{ name: "flour", amount: 100000000, unit: "liter", storeId: null }],
    ]);
    // Refused as typed alone is, it is back to be corrected.
    expect(now().lines.map(({ name }) => name)).toEqual(["flour"]);
  });
});
