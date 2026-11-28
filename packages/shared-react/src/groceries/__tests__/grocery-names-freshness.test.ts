import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useGroceriesMutations, useGroceriesSubscription } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { trackedEvent } from "../../../__tests__/realtime/tracked-event";
import { createMockGroceriesData, createMockGrocery } from "./test-utils";

const sends = { create: vi.fn(), update: vi.fn() };
const events: Record<string, (data: unknown) => void> = {};
const listKey = ["groceries", "list"];
const namesKey = ["groceries", "names"];

const subscription = (name: string) => ({
  subscriptionOptions: (_input: unknown, options: { onData: (data: unknown) => void }) => {
    events[name] = options.onData;

    return { queryKey: [name] };
  },
});

vi.mock("@trpc/tanstack-react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSubscription: vi.fn(() => ({ data: undefined, error: null, isLoading: false })),
}));
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    groceries: {
      list: { queryKey: () => listKey },
      names: { queryKey: () => namesKey },
      ...Object.fromEntries(
        [
          "create",
          "update",
          "toggle",
          "delete",
          "clear",
          "createRecurring",
          "updateRecurring",
          "deleteRecurring",
          "detachRecurring",
          "checkRecurring",
          "markAllDone",
          "assignToStore",
          "reorderInStore",
        ].map((name) => [
          name,
          {
            mutationOptions: (o?: object) => ({
              ...o,
              mutationFn: sends[name as keyof typeof sends] ?? vi.fn(),
            }),
          },
        ])
      ),
      onCreated: subscription("onCreated"),
      onUpdated: subscription("onUpdated"),
      onDeleted: subscription("onDeleted"),
      onRecurringCreated: subscription("onRecurringCreated"),
      onRecurringUpdated: subscription("onRecurringUpdated"),
      onRecurringDeleted: subscription("onRecurringDeleted"),
      onFailed: subscription("onFailed"),
      onStale: subscription("onStale"),
    },
  }),
}));
vi.mock("../../config", () => ({
  useUnitsQuery: () => ({ units: { volumeUnits: [], weightUnits: [], defaultUnit: "piece" } }),
}));
vi.mock("@norish/shared/lib/helpers", () => ({
  parseIngredientWithDefaults: vi.fn((raw: string) => [
    { description: raw.replace(/^\d+\s+/u, ""), quantity: 1, unitOfMeasure: "piece" },
  ]),
}));

// The acting member's own write settles, and the household event for it reaches them as well.
describe("the grocery names, for the member who made the write", () => {
  const queryClient = createTestQueryClient();
  const nameReads = () =>
    invalidate.mock.calls.filter(([filters]) => filters?.queryKey === namesKey).length;
  let invalidate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sends.create.mockReset().mockImplementation(async (rows: Array<{ id: string }>) => ({
      ids: rows.map((row) => row.id),
    }));
    sends.update.mockReset().mockResolvedValue({ success: true, stale: false });
    queryClient.clear();
    queryClient.setQueryData(
      listKey,
      createMockGroceriesData([createMockGrocery({ id: "g1", name: "Milk", amount: 1 })], [])
    );
    queryClient.setQueryData(namesKey, ["Milk"]);
    invalidate = vi.spyOn(queryClient, "invalidateQueries");
  });

  const member = () => {
    const wrapper = createTestWrapper(queryClient);

    renderHook(() => useGroceriesSubscription(), { wrapper });

    return renderHook(() => useGroceriesMutations(), { wrapper }).result;
  };
  const settled = () =>
    act(() => vi.waitFor(() => expect(queryClient.isMutating()).toBe(0)).then(() => undefined));

  it("is read once for an add", async () => {
    const mutations = member();

    act(() => mutations.current.createGrocery("Bread"));
    await settled();
    act(() =>
      events.onCreated!(
        trackedEvent({ groceries: [createMockGrocery({ id: "g2", name: "Bread" })] })
      )
    );

    expect(nameReads()).toBe(1);
  });

  it("is not read for an edit that keeps the name", async () => {
    const mutations = member();

    act(() => mutations.current.updateGrocery("g1", "2 Milk"));
    await settled();
    act(() =>
      events.onUpdated!(
        trackedEvent({
          changedGroceries: [createMockGrocery({ id: "g1", name: "Milk", amount: 2, version: 2 })],
        })
      )
    );

    expect(nameReads()).toBe(0);
  });

  it("is read once for a rename", async () => {
    const mutations = member();

    act(() => mutations.current.updateGrocery("g1", "Oat milk"));
    await settled();
    act(() =>
      events.onUpdated!(
        trackedEvent({
          changedGroceries: [createMockGrocery({ id: "g1", name: "Oat milk", version: 2 })],
        })
      )
    );

    expect(nameReads()).toBe(1);
  });
});
