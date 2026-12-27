import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useUsuals } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { createMockGroceriesData, createMockGrocery } from "./test-utils";

const addGroceries = vi.hoisted(() => vi.fn(async () => true));

vi.mock("../use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({ addGroceries, createRecurringGrocery: vi.fn() }),
}));
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    groceries: {
      usuals: {
        queryOptions: () => ({
          queryKey: ["groceries", "usuals"],
          queryFn: () => new Promise(() => {}),
        }),
      },
      list: {
        queryOptions: () => ({
          queryKey: ["groceries", "list"],
          queryFn: () => new Promise(() => {}),
        }),
      },
    },
  }),
}));
const names = Array.from({ length: 22 }, (_, at) => `food ${at}`);

function setup(listed: Array<[string, boolean]>) {
  const queryClient = createTestQueryClient();
  const list = (lines: Array<[string, boolean]>) =>
    queryClient.setQueryData(
      ["groceries", "list"],
      createMockGroceriesData(
        lines.map(([name, isDone]) => createMockGrocery({ name, isDone })),
        []
      )
    );

  queryClient.setQueryData(["groceries", "usuals"], names);
  list(listed);

  return { list, ...renderHook(() => useUsuals(), { wrapper: createTestWrapper(queryClient) }) };
}

describe("useUsuals", () => {
  it("offers 20, leaving out a food with an open line in any spelling", () => {
    const { result } = setup([
      ["FOOD 0", false],
      ["food 1", true],
    ]);

    expect(result.current.chips.map(({ name }) => name)).toEqual(names.slice(1, 21));
  });

  it("adds a name as it stands, reading no amount out of it", () => {
    const { result } = setup([]);

    act(() => result.current.add("food 7", "store"));

    expect(addGroceries).toHaveBeenCalledWith([
      { name: "food 7", amount: null, unit: null, storeId: "store" },
    ]);
  });

  it("gives a tapped one's chip to the next and keeps its row, on the list", async () => {
    const { result, list } = setup([]);

    act(() => {
      result.current.add("food 0", null);
      list([["food 0", false]]);
    });

    await waitFor(() => expect(result.current.chips[0]!.name).toBe("food 1"));
    expect(result.current.chips.at(-1)!.name).toBe("food 20");
    expect(result.current.all[0]).toMatchObject({ name: "food 0", onList: true });
    expect(result.current.all).toHaveLength(20);
  });
});
