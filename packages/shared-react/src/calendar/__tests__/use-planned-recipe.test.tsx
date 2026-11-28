import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { CalendarRangeProvider } from "../calendar-range-store";
import { usePlannedRecipe } from "../use-planned-recipe";

const readRange = vi.fn<(input: { startISO: string; endISO: string }) => Promise<unknown[]>>();

vi.mock("../../reader/use-household", () => ({ useHousehold: () => ({ household: null }) }));
// The Reader's household is not read yet, and no plan is shared with it.
vi.mock("../../reader/use-permissions", () => ({
  usePermissions: <T,>(select: (permissions: { householdId: null; planSharers: [] }) => T) =>
    select({ householdId: null, planSharers: [] }),
}));
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    permissions: { get: { queryKey: () => [["permissions", "get"], { type: "query" }] } },
    calendar: {
      listItems: {
        queryKey: () => ["calendar", "listItems"],
        queryOptions: (input: { startISO: string; endISO: string }) => ({
          queryKey: ["calendar", "listItems", { input }],
          queryFn: () => readRange(input),
        }),
      },
    },
  }),
}));

const ITEM = {
  id: "item-1",
  userId: "u1",
  date: "2026-11-12",
  slot: "Dinner",
  sortOrder: 0,
  itemType: "recipe",
  recipeId: "recipe-1",
  title: null,
  version: 1,
  recipeName: "Soup",
  recipeImage: null,
  servings: 2,
  calories: null,
};

function render(id: string | null) {
  const client = createTestQueryClient();
  const Providers = createTestWrapper(client);
  const hook = renderHook(() => usePlannedRecipe(id), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Providers>
        <CalendarRangeProvider today="2026-11-11">{children}</CalendarRangeProvider>
      </Providers>
    ),
  });

  return { ...hook, client };
}

describe("usePlannedRecipe", () => {
  it("holds the planned recipe, and is gone once it is a note or deleted", async () => {
    readRange.mockResolvedValue([ITEM]);
    const { result, client } = render("item-1");

    expect(result.current.gone).toBe(false);
    await waitFor(() => expect(result.current.planned?.recipeName).toBe("Soup"));
    expect(result.current.gone).toBe(false);

    readRange.mockResolvedValue([{ ...ITEM, itemType: "note", recipeId: null, title: "Soup" }]);
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(result.current.gone).toBe(true));
    expect(result.current.planned).toBeNull();

    readRange.mockResolvedValue([]);
    await act(() => client.invalidateQueries());
    expect(result.current.gone).toBe(true);
  });
});
