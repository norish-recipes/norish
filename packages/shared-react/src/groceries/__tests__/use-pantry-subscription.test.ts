/** The Pantry's events over the cached list: each lands once, in whatever order it arrives. */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { usePantrySubscription } from "../use-pantry-subscription";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);
const deliver = vi.hoisted(() => ({}) as Record<string, (payload: unknown) => void>);

vi.mock("../../realtime", () => ({
  useKeepsCurrent: () => undefined,
  useRealtimeSubscription: (event: string, { onEvent }: { onEvent: (p: unknown) => void }) => {
    deliver[event] = onEvent;
  },
}));
vi.mock("../../trpc", () => {
  const path = (key: string) => ({
    pathKey: () => [key],
    pathFilter: () => ({ queryKey: [key] }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        pathKey: () => [["pantry"]],
        list: { queryKey: () => PANTRY_KEY },
        suggestions: { queryKey: () => ["pantry", "suggestions"] },
        onAdded: "added",
        onUpdated: "updated",
        onRemoved: "removed",
      },
      library: { list: path("library") },
      cookbooks: { recipes: path("cookbooks") },
    }),
  };
});

const MILK = createMockPantryIngredient({ id: "milk", name: "milk", amount: 1 });
const MORE = { ...MILK, amount: 3, version: 2 };
const added = { event: "added", payload: { item: MILK } };
const updated = { event: "updated", payload: { item: MORE } };
const removed = { event: "removed", payload: { itemId: "milk" } };

/** Every order of `events`. */
const ordersOf = <T>(events: T[]): T[][] =>
  events.length === 0
    ? [[]]
    : events.flatMap((event, index) =>
        ordersOf(events.filter((_, at) => at !== index)).map((rest) => [event, ...rest])
      );
/** Every order of `events`, each delivered once or twice. */
const deliveries = <T>(events: T[]) =>
  events
    .reduce<T[][]>(
      (sets, event) =>
        sets.flatMap((set) => [
          [...set, event],
          [...set, event, event],
        ]),
      [[]]
    )
    .flatMap(ordersOf);

describe("usePantrySubscription", () => {
  const render = (held: PantryIngredientDto[] | undefined) => {
    const queryClient = createTestQueryClient();

    if (held) queryClient.setQueryData(PANTRY_KEY, held);
    renderHook(() => usePantrySubscription(), { wrapper: createTestWrapper(queryClient) });

    return queryClient;
  };
  const land = (
    events: Array<{ event: string; payload: unknown }>,
    held: PantryIngredientDto[] | undefined = []
  ) => {
    const queryClient = render(held);

    act(() => events.forEach(({ event, payload }) => deliver[event]!(payload)));

    return queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY);
  };

  it("ends on the newest entry, however its add and update arrive", () => {
    for (const events of deliveries([added, updated])) expect(land(events)).toEqual([MORE]);
  });

  it("ends without a removed entry, however its events arrive", () => {
    for (const events of deliveries([added, updated, removed])) expect(land(events)).toEqual([]);
  });

  it.each([added, updated, removed])("leaves a Pantry never read unread on $event", (event) => {
    const queryClient = render(undefined);

    act(() => deliver[event.event]!(event.payload));
    expect(queryClient.getQueryState(PANTRY_KEY)?.data).toBeUndefined();
  });

  it("updates an entry a read brought back after its removal", () => {
    const queryClient = render([]);

    act(() => deliver.removed!(removed.payload));
    queryClient.setQueryData(PANTRY_KEY, [MILK]);
    act(() => deliver.updated!(updated.payload));
    expect(queryClient.getQueryData(PANTRY_KEY)).toEqual([MORE]);
  });
});
