/** The Pantry's events over the cached list: each lands once, in whatever order it arrives. */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantrySubscription } from "../use-pantry-subscription";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "entries"]);

vi.mock("../../config", () => ({ useSpellingRules: () => BASE_SPELLING_RULES }));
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
        entries: { queryKey: () => PANTRY_KEY },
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

  const entry = (id: string, expiryDate: string | null, fields = {}) => ({
    ...MILK,
    id,
    expiryDate,
    ...fields,
  });

  it.each([
    [
      "folds one entry onto another's date and uses a third up",
      [entry("a", "2026-12-18"), entry("b", "2026-12-22"), entry("c", "2026-12-24")],
      {
        id: "a",
        entries: [
          { id: "a", version: 1, edit: { expiryDate: "2026-12-22" } },
          { id: "c", version: 1, used: true },
        ],
      },
      ["updated"],
    ],
    [
      "uses the last entries up",
      [entry("a", "2026-12-18"), entry("b", "2026-12-22")],
      {
        id: "a",
        entries: [
          { id: "a", version: 1, used: true },
          { id: "b", version: 1, used: true },
        ],
      },
      ["updated"],
    ],
    [
      "uses one up and puts another in",
      [entry("a", "2026-12-18"), entry("b", "2026-12-22")],
      {
        id: "a",
        entries: [{ id: "a", version: 1, used: true }],
        restock: { id: "new", amount: 2, unit: null, expiryDate: "2026-12-24" },
      },
      ["added"],
    ],
    [
      "uses one up and leaves another alone",
      [entry("a", "2026-12-18"), entry("b", "2026-12-22")],
      { id: "a", entries: [{ id: "a", version: 1, used: true }] },
      ["removed"],
    ],
  ])(
    "ends as the server has it after a save that %s, however its events arrive",
    async (_, before, save, kinds) => {
      const server = fakePantryServer(before);

      await expect(server.saveFood(save)).resolves.toMatchObject({ stale: false });
      const after = server.rows();
      const ids = (rows: PantryIngredientDto[]) => rows.map((row) => row.id);
      const removedIds = ids(before).filter((id) => !ids(after).includes(id));
      // As the router announces them: what is left of the food carries the ids gone.
      const left = after
        .filter((item) => !before.includes(item))
        .map((item) => ({
          event: ids(before).includes(item.id) ? "updated" : "added",
          payload: { item, removedIds } as object,
        }));
      const events =
        left.length > 0
          ? left
          : removedIds.map((itemId) => ({ event: "removed", payload: { itemId } as object }));
      const byId = (rows: PantryIngredientDto[] = []) =>
        rows.toSorted((a, b) => a.id.localeCompare(b.id));

      expect(events.map(({ event }) => event).sort()).toEqual(kinds);
      for (const order of deliveries(events)) {
        expect(byId(land(order, before))).toEqual(byId(after));
      }
    }
  );

  const ranOut = { ...MILK, runOut: true, version: 2 };
  const restocked = { ...MILK, id: "restocked", amount: 3 };

  it.each(["no write", "a write"])(
    "puts a housemate's restock in the run-out entry's place at once, with %s under way",
    async (writing) => {
      const queryClient = render([ranOut]);

      if (writing === "a write") {
        void queryClient
          .getMutationCache()
          .build(queryClient, {
            mutationKey: [["pantry"]],
            mutationFn: () => new Promise(() => {}),
          })
          .execute(undefined);
      }
      act(() => deliver.added!({ item: restocked, removedIds: ["milk"] }));
      expect(queryClient.getQueryData(PANTRY_KEY)).toEqual([restocked]);
    }
  );

  it("keeps a food at home or run out, never both, however its restock arrives unexplained", () => {
    for (const events of deliveries([
      { event: "added", payload: { item: restocked } },
      { event: "updated", payload: { item: ranOut } },
    ])) {
      expect(land(events, [MILK])).toEqual([restocked]);
      expect(land(events)).toEqual([restocked]);
    }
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
