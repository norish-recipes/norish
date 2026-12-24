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
    add: async (reading = false) => {
      const ended: string[] = [];

      act(() =>
        result.current.add({
          typed: null,
          reading,
          saved: () => ended.push("saved"),
          finish: () => ended.push("finish"),
        })
      );
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

      return ended;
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

  it("adds every row together, and empties only once they are in", async () => {
    const { add, now, say } = await list();
    let accept = (_added: boolean) => {};

    server.addGroceries.mockReturnValue(new Promise((resolve) => (accept = resolve)));
    const group = await say(said("milk", { amount: 1, unit: "liter" }), said("eggs"));

    expect(await add()).toEqual([]);
    expect(server.addGroceries).toHaveBeenCalledExactlyOnceWith([
      { name: "milk", amount: 1, unit: "liter", storeId: null },
      { name: "eggs", amount: null, unit: null, storeId: null },
    ]);
    // On their way: still there, not added twice, and no later reading changes them.
    expect(now().canSave).toBe(false);
    await add();
    act(() => now().replaceGroup(group, [said("milk", { amount: 5 })]));
    expect(now().lines).toMatchObject([{ name: "eggs" }, { name: "milk", amount: 1 }]);
    expect(server.addGroceries).toHaveBeenCalledOnce();
    await act(async () => accept(true));
    expect(now().lines).toEqual([]);
  });

  it("holds up only the rows of a Store since deleted, and stays on the list", async () => {
    const { add, now, say, row } = await list();

    server.addGroceries.mockImplementation(async (lines: Array<{ storeId: string | null }>) =>
      lines.every(({ storeId }) => storeId !== "s-bakery")
    );
    await say(said("bread"), said("milk"), said("eggs"));
    act(() => void now().setStore(row("bread").key, "s-bakery"));
    expect(await add()).toEqual([]);
    expect(now().lines.map(({ name }) => name)).toEqual(["bread"]);
    expect(now().canSave).toBe(true);
  });

  it("finishes once all is in, or stays for what is still being read", async () => {
    const { add, say } = await list();

    await say(said("milk"));
    expect(await add(true)).toEqual(["saved"]);
    expect(await add()).toEqual(["finish"]);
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
});
