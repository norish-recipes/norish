import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import units from "@norish/config/units.default.json";
import { useGroceryCompletions } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { createMockGroceriesData, createMockGrocery } from "./test-utils";

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    groceries: {
      names: {
        queryOptions: () => ({ queryKey: ["groceries", "names"], queryFn: async () => [] }),
      },
      list: {
        queryOptions: () => ({ queryKey: ["groceries", "list"], queryFn: async () => ({}) }),
      },
    },
  }),
}));
vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units }) }));

function complete(raw: string, names: string[], listed: Array<[string, boolean]> = []) {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(["groceries", "names"], names);
  queryClient.setQueryData(
    ["groceries", "list"],
    createMockGroceriesData(
      listed.map(([name, isDone]) => createMockGrocery({ name, isDone })),
      []
    )
  );

  return renderHook(() => useGroceryCompletions(raw), {
    wrapper: createTestWrapper(queryClient),
  }).result.current;
}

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

  it("offers nothing wrong after an amount glued to an x", () => {
    // The parser reads "2x mi" as the name "x mi", which no name starts with.
    expect(complete("2x mi", ["Milk", "Xmas cake"])).toEqual({ offered: [], ghost: null });
  });

  it("offers nothing while the field holds only an amount", () => {
    expect(complete("2", ["2 % milk", "Milk"])).toEqual({ offered: [], ghost: null });
  });

  it("offers nothing for an empty name", () => {
    expect(complete("", ["Milk"])).toEqual({ offered: [], ghost: null });
    expect(complete("  ", ["Milk"])).toEqual({ offered: [], ghost: null });
  });

  it("skips a name still open on the list, and offers a done or archived one", () => {
    const { offered } = complete(
      "b",
      ["Bread", "Butter", "Beans"],
      [
        ["bread", false],
        ["Butter", true],
      ]
    );

    expect(offered.map(({ text }) => text)).toEqual(["Butter", "Beans"]);
  });
});
