// A planned item reaches every cached range from the actor's own result and the echo
// alike, so a range cached for another screen shows it without a refetch (#583).

import { act } from "react";
import { dehydrate, hydrate, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import type { PlannedItemWithRecipePayload } from "@norish/shared/contracts/zod";

import { renderHookWithClient } from "../../../__tests__/hooks/render-hook";
import { trackedEvent } from "../../../__tests__/realtime/tracked-event";
import { householdQueryKey } from "../../offline/household";
import { calendarInputOfQueryKey, upsertItemInRange } from "../calendar-cache-merge";
import { useCalendarMutations } from "../use-calendar-mutations";
import { useCalendarQuery } from "../use-calendar-query";
import { useCalendarSubscription, useSharedPlanSubscription } from "../use-calendar-subscription";

const useSubscriptionMock = vi.hoisted(() => vi.fn());
const createItemMutate = vi.hoisted(() => vi.fn());
// What the server answers for a range; every read fails by default, as it does Offline.
const readRange = vi.hoisted(() => vi.fn());

vi.mock("@trpc/tanstack-react-query", async () => {
  const actual = await vi.importActual<typeof import("@trpc/tanstack-react-query")>(
    "@trpc/tanstack-react-query"
  );

  return { ...actual, useSubscription: useSubscriptionMock };
});

const PATH = ["calendar", "listItems"];
const rangeKey = (startISO: string, endISO: string) => [
  PATH,
  { input: { startISO, endISO }, type: "query" },
];
const THIS_WEEK = { startISO: "2026-09-21", endISO: "2026-09-27" };
const CALENDAR_PAGE = { startISO: "2026-09-07", endISO: "2026-10-11" };
const LAST_MONTH = { startISO: "2026-08-01", endISO: "2026-08-31" };

function procedure(name: string) {
  return { subscriptionOptions: (_input: undefined, opts: object) => ({ name, ...opts }) };
}

const trpc = {
  permissions: { get: { queryKey: () => [["permissions", "get"], { type: "query" }] } },
  calendar: {
    listItems: {
      pathKey: () => [PATH],
      queryKey: (input?: { startISO: string; endISO: string }) =>
        input ? rangeKey(input.startISO, input.endISO) : [PATH],
      queryOptions: (input: { startISO: string; endISO: string }, opts: object) => ({
        queryKey: rangeKey(input.startISO, input.endISO),
        queryFn: () => readRange(input),
        ...opts,
      }),
    },
    createItem: {
      mutationOptions: (opts: object) => ({ mutationKey: [["calendar", "createItem"]], ...opts }),
    },
    deleteItem: {
      mutationOptions: (opts: object) => ({ mutationKey: [["calendar", "deleteItem"]], ...opts }),
    },
    moveItem: {
      mutationOptions: (opts: object) => ({ mutationKey: [["calendar", "moveItem"]], ...opts }),
    },
    editItem: {
      mutationOptions: (opts: object) => ({ mutationKey: [["calendar", "editItem"]], ...opts }),
    },
    onItemCreated: procedure("onItemCreated"),
    onItemDeleted: procedure("onItemDeleted"),
    onItemMoved: procedure("onItemMoved"),
    onItemUpdated: procedure("onItemUpdated"),
    onSharedPlanChanged: procedure("onSharedPlanChanged"),
  },
  groceries: { list: { queryKey: () => [["groceries", "list"]] } },
  recipes: {
    pathKey: () => [["recipes"]],
    onUpdated: procedure("recipes.onUpdated"),
    list: { pathKey: () => [["recipes", "list"]] },
    get: { queryKey: (input: { id: string }) => [["recipes", "get"], { input, type: "query" }] },
  },
};

// The Reader's household is not read yet, and no plan is shared with it.
vi.mock("../../reader/use-permissions", () => ({
  usePermissions: <T,>(select: (permissions: { householdId: null; planSharers: [] }) => T) =>
    select({ householdId: null, planSharers: [] }),
}));
vi.mock("../../trpc", () => ({ useTRPC: () => trpc }));

beforeEach(() => {
  readRange.mockReset();
  readRange.mockRejectedValue(new Error("Offline"));
});

const rangeKeyOf = (range: { startISO: string; endISO: string }) =>
  rangeKey(range.startISO, range.endISO);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function payload(
  overrides: Partial<PlannedItemWithRecipePayload> = {}
): PlannedItemWithRecipePayload {
  return {
    id: "item-1",
    householdId: "ours",
    joinedHouseholdId: null,
    userId: "user-1",
    date: "2026-09-23",
    slot: "Dinner",
    sortOrder: 0,
    itemType: "recipe",
    recipeId: "recipe-1",
    title: null,
    version: 1,
    recipeName: "Stew",
    recipeImage: null,
    servings: 4,
    calories: null,
    ...overrides,
  } as PlannedItemWithRecipePayload;
}

function cachedItem(overrides: Partial<PlannedItemFromQuery> = {}): PlannedItemFromQuery {
  return {
    ...payload(),
    recipeId: "recipe-0",
    id: "item-0",
    date: "2026-09-22",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  } as PlannedItemFromQuery;
}

function idsIn(queryClient: QueryClient, range: { startISO: string; endISO: string }) {
  return (
    queryClient.getQueryData<PlannedItemFromQuery[]>(rangeKey(range.startISO, range.endISO)) ?? []
  ).map((item) => item.id);
}

describe("calendarInputOfQueryKey", () => {
  it("reads the range a listItems key was made for, and nothing from other shapes", () => {
    expect(calendarInputOfQueryKey(rangeKey("2026-09-01", "2026-09-30"))).toEqual({
      range: { startISO: "2026-09-01", endISO: "2026-09-30" },
      plan: undefined,
    });
    expect(calendarInputOfQueryKey([PATH])).toBeNull();
    expect(calendarInputOfQueryKey([PATH, { type: "query" }])).toBeNull();
    expect(calendarInputOfQueryKey([PATH, { input: { startISO: 1 }, type: "query" }])).toBeNull();
  });

  it("reads the plan a listItems key was made for", () => {
    const keyOf = (plan: unknown) => [PATH, { input: { ...THIS_WEEK, plan }, type: "query" }];

    expect(calendarInputOfQueryKey(keyOf("all"))?.plan).toBe("all");
    expect(calendarInputOfQueryKey(keyOf({ householdId: "smiths" }))?.plan).toEqual({
      householdId: "smiths",
    });
    expect(calendarInputOfQueryKey(keyOf({ householdId: 1 }))?.plan).toBeUndefined();
  });
});

describe("calendar cache convergence across ranges", () => {
  let queryClient: QueryClient;
  let unmount: () => void = () => {};

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // The Reader's household is known, so its own entries may be written.
    queryClient.setQueryData([["permissions", "get"], { type: "query" }], { householdId: "ours" });
    useSubscriptionMock.mockReset();
    createItemMutate.mockReset();
    // The dashboard's week and the calendar page's range are both cached; a
    // range that never fetched is not, and stays that way.
    queryClient.setQueryData(rangeKey(THIS_WEEK.startISO, THIS_WEEK.endISO), [cachedItem()]);
    queryClient.setQueryData(rangeKey(CALENDAR_PAGE.startISO, CALENDAR_PAGE.endISO), [
      cachedItem(),
    ]);
    queryClient.setQueryData(rangeKey(LAST_MONTH.startISO, LAST_MONTH.endISO), []);
  });

  afterEach(() => {
    unmount();
    unmount = () => {};
  });

  function mountSubscription() {
    ({ unmount } = renderHookWithClient(queryClient, () => {
      useCalendarSubscription();
      useSharedPlanSubscription();
    }));
  }

  function handler(name: string) {
    const call = useSubscriptionMock.mock.calls.find(
      ([options]) => (options as { name: string }).name === name
    );

    if (!call) throw new Error(`no subscription named ${name}`);

    return (call[0] as { onData: (data: unknown) => void }).onData;
  }

  it("lands the household's own echoes in its plan's ranges, never in another household's plan", () => {
    const both = [PATH, { input: { ...THIS_WEEK, plan: "all" }, type: "query" }];
    const theirs = [
      PATH,
      { input: { ...THIS_WEEK, plan: { householdId: "smiths" } }, type: "query" },
    ];
    const ids = (key: unknown[]) =>
      queryClient.getQueryData<PlannedItemFromQuery[]>(key)?.map((item) => item.id);

    queryClient.setQueryData(both, [cachedItem()]);
    queryClient.setQueryData(theirs, [cachedItem({ id: "smiths-0", householdId: "smiths" })]);
    mountSubscription();

    act(() => handler("onItemCreated")(trackedEvent({ item: payload() })));
    act(() => handler("onItemDeleted")(trackedEvent({ itemId: "smiths-0" })));

    expect(ids(both)).toEqual(["item-0", "item-1"]);
    expect(ids(theirs)).toEqual(["smiths-0"]);
  });

  it("rereads the ranges of each plan showing a shared plan that changed, and no other", () => {
    const both = [PATH, { input: { ...THIS_WEEK, plan: "all" }, type: "query" }];
    const theirs = [
      PATH,
      { input: { ...THIS_WEEK, plan: { householdId: "smiths" } }, type: "query" },
    ];
    const others = [
      PATH,
      { input: { ...THIS_WEEK, plan: { householdId: "jones" } }, type: "query" },
    ];

    for (const key of [both, theirs, others]) queryClient.setQueryData(key, []);
    mountSubscription();

    act(() => handler("onSharedPlanChanged")(trackedEvent({ householdId: "smiths" })));

    expect(queryClient.getQueryState(both)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(theirs)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(others)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(rangeKeyOf(THIS_WEEK))?.isInvalidated).toBe(false);
  });

  it("rereads the pages of a plan's recipes the Reader sees only through it, and no other", () => {
    const page = (id: string) => [["recipes", "get"], { input: { id }, type: "query" }];
    const nutrition = [["recipes", "nutrition"], { input: { recipeId: "stew" }, type: "query" }];

    queryClient.setQueryData([["permissions", "get"], { type: "query" }], {
      householdId: "ours",
      recipeSharers: [{ id: "jones", name: "The Joneses", expiresAt: null }],
      planSharers: [
        { id: "smiths", name: "The Smiths", expiresAt: null },
        { id: "jones", name: "The Joneses", expiresAt: null },
      ],
    });
    queryClient.setQueryData(page("stew"), { id: "stew", householdId: "smiths" });
    queryClient.setQueryData(nutrition, { calories: 300 });
    queryClient.setQueryData(page("soup"), { id: "soup", householdId: "ours" });
    queryClient.setQueryData(page("pie"), { id: "pie", householdId: "jones" });
    mountSubscription();

    act(() => handler("onSharedPlanChanged")(trackedEvent({ householdId: "smiths" })));
    act(() => handler("onSharedPlanChanged")(trackedEvent({ householdId: "jones" })));

    expect(queryClient.getQueryState(page("stew"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(nutrition)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(page("soup"))?.isInvalidated).toBe(false);
    // A recipe share shows the Joneses' Pie whatever their plan holds.
    expect(queryClient.getQueryState(page("pie"))?.isInvalidated).toBe(false);
  });

  it("rereads a shared plan's ranges when an own entry joins one of its entries or leaves it", () => {
    const both = [PATH, { input: { ...THIS_WEEK, plan: "all" }, type: "query" }];
    const rereads = () => queryClient.getQueryState(both)?.isInvalidated;

    queryClient.setQueryData(both, [cachedItem()]);
    mountSubscription();

    act(() => handler("onItemUpdated")(trackedEvent({ item: payload({ id: "item-0" }) })));
    expect(rereads()).toBe(false);

    const joined = payload({ id: "item-0", version: 2, joinedHouseholdId: "smiths" });

    act(() => handler("onItemUpdated")(trackedEvent({ item: joined })));
    expect(rereads()).toBe(true);

    queryClient.setQueryData(both, [cachedItem({ joinedHouseholdId: "smiths", version: 2 })]);
    act(() => handler("onItemDeleted")(trackedEvent({ itemId: "item-0" })));
    expect(rereads()).toBe(true);
  });

  it("rereads a shared plan's ranges when another member moves a joined entry away", () => {
    const both = [PATH, { input: { ...THIS_WEEK, plan: "all" }, type: "query" }];

    for (const key of [both, rangeKeyOf(THIS_WEEK), rangeKeyOf(CALENDAR_PAGE)]) {
      queryClient.setQueryData(key, [cachedItem({ joinedHouseholdId: "smiths", version: 2 })]);
    }
    mountSubscription();

    const moved = payload({ id: "item-0", date: "2026-09-24", version: 3 });

    act(() =>
      handler("onItemMoved")(
        trackedEvent({
          item: moved,
          targetSlotItems: [],
          sourceSlotItems: null,
          oldDate: "2026-09-22",
          oldSlot: "Dinner",
          oldSortOrder: 0,
        })
      )
    );
    expect(queryClient.getQueryState(both)?.isInvalidated).toBe(true);
  });

  it("places an echoed create in every cached range its date falls in", () => {
    mountSubscription();

    act(() => handler("onItemCreated")(trackedEvent({ item: payload() })));

    expect(idsIn(queryClient, THIS_WEEK)).toEqual(["item-0", "item-1"]);
    expect(idsIn(queryClient, CALENDAR_PAGE)).toEqual(["item-0", "item-1"]);
    expect(idsIn(queryClient, LAST_MONTH)).toEqual([]);
    expect(queryClient.getQueryData([PATH])).toBeUndefined();
  });

  it("moves an edited item between ranges by its new date", () => {
    mountSubscription();
    act(() => handler("onItemCreated")(trackedEvent({ item: payload() })));

    act(() =>
      handler("onItemUpdated")(trackedEvent({ item: payload({ date: "2026-10-05", version: 2 }) }))
    );

    // Out of this week, still on the calendar page's range, at the new version.
    expect(idsIn(queryClient, THIS_WEEK)).toEqual(["item-0"]);
    expect(idsIn(queryClient, CALENDAR_PAGE)).toEqual(["item-0", "item-1"]);
    expect(
      queryClient
        .getQueryData<PlannedItemFromQuery[]>(
          rangeKey(CALENDAR_PAGE.startISO, CALENDAR_PAGE.endISO)
        )
        ?.find((item) => item.id === "item-1")?.version
    ).toBe(2);
  });

  it("lands a move echo in every cached range, leaving and entering ranges by date", () => {
    mountSubscription();
    const moved = (date: string, version: number) =>
      trackedEvent({
        item: payload({ id: "item-0", date, slot: "Lunch", version }),
        targetSlotItems: [{ id: "item-0", sortOrder: 0 }],
        sourceSlotItems: [],
        oldDate: "2026-09-22",
        oldSlot: "Dinner",
        oldSortOrder: 0,
      });

    act(() => handler("onItemMoved")(moved("2026-09-24", 2)));

    for (const range of [THIS_WEEK, CALENDAR_PAGE]) {
      expect(
        queryClient.getQueryData<PlannedItemFromQuery[]>(rangeKey(range.startISO, range.endISO))
      ).toEqual([expect.objectContaining({ id: "item-0", date: "2026-09-24", version: 2 })]);
    }

    act(() => handler("onItemMoved")(moved("2026-08-15", 3)));

    expect(idsIn(queryClient, THIS_WEEK)).toEqual([]);
    expect(idsIn(queryClient, CALENDAR_PAGE)).toEqual([]);
    expect(
      queryClient.getQueryData<PlannedItemFromQuery[]>(
        rangeKey(LAST_MONTH.startISO, LAST_MONTH.endISO)
      )
    ).toEqual([expect.objectContaining({ id: "item-0", date: "2026-08-15", version: 3 })]);
  });

  it("leaves a range holding neither date of a move echo unchanged", () => {
    const august = [cachedItem({ id: "item-aug", date: "2026-08-10", sortOrder: 0 })];

    queryClient.setQueryData(rangeKeyOf(LAST_MONTH), august);
    mountSubscription();

    act(() =>
      handler("onItemMoved")(
        trackedEvent({
          item: payload({ id: "item-0", date: "2026-09-24", slot: "Lunch", version: 2 }),
          targetSlotItems: [{ id: "item-0", sortOrder: 0 }],
          sourceSlotItems: [],
          oldDate: "2026-09-22",
          oldSlot: "Dinner",
          oldSortOrder: 0,
        })
      )
    );

    expect(queryClient.getQueryData(rangeKeyOf(LAST_MONTH))).toEqual(august);
  });

  it("gives slot-mates in every range the order a move echo sends", () => {
    const items = [
      cachedItem({ id: "item-0", date: "2026-09-22", slot: "Dinner", sortOrder: 0 }),
      cachedItem({ id: "item-a", date: "2026-09-22", slot: "Dinner", sortOrder: 1 }),
      cachedItem({ id: "item-b", date: "2026-09-24", slot: "Lunch", sortOrder: 0 }),
    ];

    queryClient.setQueryData(rangeKeyOf(THIS_WEEK), items);
    queryClient.setQueryData(rangeKeyOf(CALENDAR_PAGE), items);
    mountSubscription();

    act(() =>
      handler("onItemMoved")(
        trackedEvent({
          item: payload({ id: "item-0", date: "2026-09-24", slot: "Lunch", version: 2 }),
          targetSlotItems: [
            { id: "item-0", sortOrder: 0 },
            { id: "item-b", sortOrder: 1 },
          ],
          sourceSlotItems: [{ id: "item-a", sortOrder: 0 }],
          oldDate: "2026-09-22",
          oldSlot: "Dinner",
          oldSortOrder: 0,
        })
      )
    );

    for (const range of [THIS_WEEK, CALENDAR_PAGE]) {
      expect(
        queryClient
          .getQueryData<PlannedItemFromQuery[]>(rangeKeyOf(range))
          ?.map(({ id, sortOrder }) => [id, sortOrder])
      ).toEqual([
        ["item-a", 0],
        ["item-0", 0],
        ["item-b", 1],
      ]);
    }
  });

  it("keeps a flagged range no component shows flagged through an echo, so mounting it reads", async () => {
    void queryClient.invalidateQueries({ queryKey: rangeKeyOf(THIS_WEEK), exact: true });
    mountSubscription();
    act(() => handler("onItemCreated")(trackedEvent({ item: payload() })));

    const server = [cachedItem({ id: "item-server", date: "2026-09-24" })];
    let items: PlannedItemFromQuery[] = [];

    readRange.mockResolvedValue(server);
    const view = renderHookWithClient(queryClient, () => {
      items = Object.values(useCalendarQuery(THIS_WEEK).calendarData).flat();
    });

    await act(async () => {
      await vi.waitFor(() => expect(items).toEqual(server));
    });
    view.unmount();
  });

  it("rereads a range whose read was in flight when a recipe was renamed", async () => {
    const first = deferred<PlannedItemFromQuery[]>();

    readRange.mockReturnValueOnce(first.promise).mockResolvedValue([cachedItem()]);
    mountSubscription();
    void queryClient.invalidateQueries({ queryKey: rangeKeyOf(THIS_WEEK), exact: true });
    const view = renderHookWithClient(queryClient, () => useCalendarQuery(THIS_WEEK));

    expect(readRange).toHaveBeenCalledTimes(1);
    act(() => handler("recipes.onUpdated")(trackedEvent({ recipe: { id: "recipe-0" } })));
    await act(async () => first.resolve([cachedItem({ recipeName: "Old" })]));

    await act(async () => {
      await vi.waitFor(() => expect(readRange).toHaveBeenCalledTimes(2));
    });
    view.unmount();
  });

  it("drops a deleted item from every cached range", () => {
    mountSubscription();

    act(() =>
      handler("onItemDeleted")(
        trackedEvent({ itemId: "item-0", date: "2026-09-22", slot: "Dinner" })
      )
    );

    expect(idsIn(queryClient, THIS_WEEK)).toEqual([]);
    expect(idsIn(queryClient, CALENDAR_PAGE)).toEqual([]);
  });

  it("places the actor's own created item from the mutation result, and the echo is then a no-op", async () => {
    let mutations: ReturnType<typeof useCalendarMutations> | null = null;

    // The server honours the client-minted id (ADR-0003).
    let minted = "";

    queryClient.setMutationDefaults([["calendar", "createItem"]], {
      mutationFn: async (input: { id: string }) => {
        minted = input.id;

        return { id: minted, item: payload({ id: minted }) };
      },
    });

    ({ unmount } = renderHookWithClient(queryClient, () => {
      mutations = useCalendarMutations();
      useCalendarSubscription();
    }));

    await act(async () => {
      mutations!.planRecipe("2026-09-23", "Dinner", "recipe-1");
      await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    });

    expect(idsIn(queryClient, THIS_WEEK)).toEqual(["item-0", minted]);

    act(() => handler("onItemCreated")(trackedEvent({ item: payload({ id: minted }) })));

    expect(idsIn(queryClient, THIS_WEEK)).toEqual(["item-0", minted]);
    expect(idsIn(queryClient, CALENDAR_PAGE)).toEqual(["item-0", minted]);
  });
});

describe("a delete, move or edit with no range", () => {
  let queryClient: QueryClient;
  let unmount: () => void = () => {};
  let mutations: ReturnType<typeof useCalendarMutations>;
  const sent = vi.fn();

  // Overlapping ranges that differ: only the calendar page's holds item-3.
  const WEEK_ITEMS = [
    cachedItem({ id: "item-0", date: "2026-09-22", sortOrder: 0, version: 2 }),
    cachedItem({ id: "item-2", date: "2026-09-22", sortOrder: 1, title: "Soup" }),
  ];
  const PAGE_ITEMS = [
    ...WEEK_ITEMS,
    cachedItem({ id: "item-3", date: "2026-10-05", slot: "Lunch", sortOrder: 0, title: "Pasta" }),
  ];

  // Each write answers with `answer`, or refuses with it when it is an Error.
  function mount(answer: unknown) {
    for (const name of ["deleteItem", "moveItem", "editItem"]) {
      queryClient.setMutationDefaults([["calendar", name]], {
        mutationFn: async (input: unknown) => {
          sent(name, input);
          if (answer instanceof Error) throw answer;
          if (answer instanceof Promise) return answer;

          return answer;
        },
      });
    }
    ({ unmount } = renderHookWithClient(queryClient, () => {
      mutations = useCalendarMutations();
    }));
  }

  async function settle() {
    await act(async () => {
      await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    });
  }

  function itemsIn(range: { startISO: string; endISO: string }) {
    return queryClient.getQueryData<PlannedItemFromQuery[]>(rangeKey(range.startISO, range.endISO));
  }

  it("never writes, queues or shows changed an entry of another household's plan", async () => {
    const both = [PATH, { input: { ...THIS_WEEK, plan: "all" }, type: "query" }];
    const theirs = cachedItem({ id: "smiths-0", householdId: "smiths" });

    queryClient.setQueryData([["permissions", "get"], { type: "query" }], { householdId: "ours" });
    queryClient.setQueryData(both, [theirs]);
    mount({ success: true, stale: false });

    act(() => {
      mutations.deleteItem("smiths-0");
      mutations.moveItem("smiths-0", "2026-09-23", "Lunch");
      mutations.saveItem("smiths-0", { title: "Mine" });
    });
    await settle();

    expect(sent).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(both)).toEqual([theirs]);
  });

  const writes = {
    delete: () => mutations.deleteItem("item-0"),
    move: () => mutations.moveItem("item-0", "2026-10-05", "Lunch", 0),
    edit: () => mutations.saveItem("item-0", { title: "Leftovers" }),
  };
  const WRITES = Object.keys(writes) as (keyof typeof writes)[];

  // What each range holds once a write lands; 2026-10-05 is past this week, on the page.
  const item = (fields: Partial<PlannedItemFromQuery>) => expect.objectContaining(fields);
  const landed = {
    delete: {
      week: [item({ id: "item-2", sortOrder: 1 })],
      page: [item({ id: "item-2", sortOrder: 1 }), item({ id: "item-3", sortOrder: 0 })],
    },
    move: {
      // The week held item-0, so it keeps it past its edge until its own read.
      week: [
        item({ id: "item-2", sortOrder: 0 }),
        item({ id: "item-0", date: "2026-10-05", slot: "Lunch", sortOrder: 0 }),
      ],
      page: [
        item({ id: "item-2", sortOrder: 0 }),
        item({ id: "item-0", date: "2026-10-05", slot: "Lunch", sortOrder: 0 }),
        item({ id: "item-3", date: "2026-10-05", slot: "Lunch", sortOrder: 1 }),
      ],
    },
    edit: {
      week: [item({ id: "item-0", title: "Leftovers" }), item({ id: "item-2", title: "Soup" })],
      page: [
        item({ id: "item-0", title: "Leftovers" }),
        item({ id: "item-2", title: "Soup" }),
        item({ id: "item-3", title: "Pasta" }),
      ],
    },
  };

  function expectLanded(write: keyof typeof writes) {
    expect(itemsIn(THIS_WEEK)).toEqual(landed[write].week);
    expect(itemsIn(CALENDAR_PAGE)).toEqual(landed[write].page);
  }

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // The Reader's household is known, so its own entries may be written.
    queryClient.setQueryData([["permissions", "get"], { type: "query" }], { householdId: "ours" });
    sent.mockReset();
    queryClient.setQueryData(rangeKey(THIS_WEEK.startISO, THIS_WEEK.endISO), WEEK_ITEMS);
    queryClient.setQueryData(rangeKey(CALENDAR_PAGE.startISO, CALENDAR_PAGE.endISO), PAGE_ITEMS);
  });

  afterEach(() => {
    unmount();
    unmount = () => {};
  });

  it.each(WRITES)(
    "lands a %s in each range by what it holds, sending the cached version",
    async (write) => {
      mount({ success: true });
      act(() => writes[write]());
      await settle();

      expectLanded(write);
      expect(sent).toHaveBeenCalledWith(
        `${write}Item`,
        expect.objectContaining({ itemId: "item-0", version: 2 })
      );
    }
  );

  it.each(WRITES)("rolls both ranges back when a %s fails", async (write) => {
    mount(new Error("refused"));
    act(() => writes[write]());
    await settle();

    expect(itemsIn(THIS_WEEK)).toEqual(WEEK_ITEMS);
    expect(itemsIn(CALENDAR_PAGE)).toEqual(PAGE_ITEMS);
  });

  it.each(WRITES)("restores nothing once the household changed under a %s", async (write) => {
    const inHousehold = (id: string) => ({ household: { id }, currentUserId: "user-1" });
    const answer = deferred<never>();
    const theirs = [cachedItem({ id: "theirs", title: "Their plan" })];

    queryClient.setQueryData(householdQueryKey(), inHousehold("h1"));
    mount(answer.promise);
    act(() => writes[write]());
    // The account moved, and the new household's plan was read under the same dates.
    act(() => {
      queryClient.setQueryData(householdQueryKey(), inHousehold("h2"));
      queryClient.setQueryData(rangeKeyOf(THIS_WEEK), theirs);
    });
    answer.reject(new Error("refused"));
    await settle();

    expect(itemsIn(THIS_WEEK)).toEqual(theirs);
  });

  it.each(["move", "edit"] as const)(
    "places no answer once the household changed under a %s",
    async (write) => {
      const inHousehold = (id: string) => ({ household: { id }, currentUserId: "user-1" });
      const answer = deferred<{ item: PlannedItemFromQuery }>();
      const theirs = [cachedItem({ id: "theirs", title: "Their plan" })];

      queryClient.setQueryData(householdQueryKey(), inHousehold("h1"));
      mount(answer.promise);
      act(() => writes[write]());
      act(() => {
        queryClient.setQueryData(householdQueryKey(), inHousehold("h2"));
        queryClient.setQueryData(rangeKeyOf(THIS_WEEK), theirs);
      });
      answer.resolve({ item: { ...WEEK_ITEMS[0]!, version: 3 } });
      await settle();

      expect(itemsIn(THIS_WEEK)).toEqual(theirs);
    }
  );

  it.each(WRITES)("keeps a Queued %s in both ranges", async (write) => {
    // Backend unreachable: the write sits in the Outbox (ADR-0009).
    mount(new TypeError("Failed to fetch"));
    act(() => writes[write]());
    await settle();

    expectLanded(write);
  });

  it("keeps a Queued move past every range, so growing to its day starts with it", async () => {
    const GROWN = { startISO: CALENDAR_PAGE.startISO, endISO: "2026-10-23" };
    let calendarData: Record<string, PlannedItemFromQuery[]> = {};

    mount(new TypeError("Failed to fetch"));
    act(() => mutations.moveItem("item-0", "2026-10-20", "Lunch", 0));
    await settle();

    const view = renderHookWithClient(queryClient, () => {
      calendarData = useCalendarQuery(GROWN).calendarData;
    });

    expect(calendarData["2026-10-20"]).toEqual([
      expect.objectContaining({ id: "item-0", date: "2026-10-20", slot: "Lunch" }),
    ]);
    view.unmount();
  });

  it.each(WRITES)("sends the newest cached copy's version with a %s", async (write) => {
    // A narrower range left behind holds an older copy, and was cached first.
    queryClient.clear();
    queryClient.setQueryData([["permissions", "get"], { type: "query" }], { householdId: "ours" });
    queryClient.setQueryData(rangeKey(THIS_WEEK.startISO, THIS_WEEK.endISO), [
      cachedItem({ id: "item-0", date: "2026-09-22", version: 1 }),
    ]);
    queryClient.setQueryData(rangeKey(CALENDAR_PAGE.startISO, CALENDAR_PAGE.endISO), [
      cachedItem({ id: "item-0", date: "2026-09-22", version: 2, title: "Newer" }),
    ]);
    mount({ success: true });
    act(() => writes[write]());
    await settle();

    expect(sent).toHaveBeenCalledWith(`${write}Item`, expect.objectContaining({ version: 2 }));
    if (write === "move") {
      expect(itemsIn(CALENDAR_PAGE)).toEqual([
        // Placed one version up, as the server writes it.
        expect.objectContaining({ id: "item-0", title: "Newer", version: 3 }),
      ]);
    }
  });

  it.each(["delete", "move"] as const)(
    "rereads the plan a joined entry stood for once the Reader's %s of it lands",
    async (write) => {
      const both = [PATH, { input: { ...THIS_WEEK, plan: "all" }, type: "query" }];
      const joined = cachedItem({ id: "item-0", version: 2, joinedHouseholdId: "smiths" });

      for (const key of [both, rangeKeyOf(THIS_WEEK), rangeKeyOf(CALENDAR_PAGE)]) {
        queryClient.setQueryData(key, [joined]);
      }
      mount(
        write === "delete"
          ? { success: true, stale: false }
          : { item: { ...joined, date: "2026-09-24", version: 3, joinedHouseholdId: null } }
      );
      act(() =>
        write === "delete"
          ? mutations.deleteItem("item-0")
          : mutations.moveItem("item-0", "2026-09-24", "Dinner", 0)
      );
      await settle();

      expect(queryClient.getQueryState(both)?.isInvalidated).toBe(true);
    }
  );

  it("rereads both ranges after rolling back a failed delete", async () => {
    mount(new Error("refused"));
    act(() => writes.delete());
    await settle();

    expect(itemsIn(THIS_WEEK)).toEqual(WEEK_ITEMS);
    expect(itemsIn(CALENDAR_PAGE)).toEqual(PAGE_ITEMS);
    for (const range of [THIS_WEEK, CALENDAR_PAGE]) {
      expect(queryClient.getQueryState(rangeKey(range.startISO, range.endISO))?.isInvalidated).toBe(
        true
      );
    }
  });

  it("lands a write in a range whose read is in flight, and in a hydrated range", async () => {
    const other = new QueryClient();
    const LATER = { startISO: "2026-09-20", endISO: "2026-09-30" };

    other.setQueryData(rangeKeyOf(LATER), WEEK_ITEMS);
    hydrate(queryClient, dehydrate(other));
    void queryClient.fetchQuery({
      queryKey: rangeKeyOf(THIS_WEEK),
      queryFn: () => new Promise(() => {}),
    });
    mount({ success: true });
    act(() => writes.delete());
    await settle();

    expect(itemsIn(THIS_WEEK)).toEqual(landed.delete.week);
    expect(itemsIn(LATER)).toEqual(landed.delete.week);
  });

  it("creates no data for a range whose read has none yet", async () => {
    const UNREAD = { startISO: "2026-09-20", endISO: "2026-09-30" };

    void queryClient.prefetchQuery({
      queryKey: rangeKeyOf(UNREAD),
      queryFn: () => new Promise(() => {}),
    });
    mount({ success: true });
    act(() => writes.delete());
    await settle();

    expect(queryClient.getQueryCache().find({ queryKey: rangeKeyOf(UNREAD) })).toBeDefined();
    expect(itemsIn(UNREAD)).toBeUndefined();
  });

  it("rereads a widened range a delete cancelled during its first read", async () => {
    const WIDER = { startISO: "2026-08-26", endISO: CALENDAR_PAGE.endISO };
    const server = [cachedItem({ id: "item-aug", date: "2026-08-28" }), ...PAGE_ITEMS.slice(1)];
    let items: PlannedItemFromQuery[] = [];

    // The first read hangs until the delete cancels it; the next one answers.
    readRange.mockImplementationOnce(() => new Promise(() => {}));
    readRange.mockResolvedValue(server);
    mount({ success: true });
    const view = renderHookWithClient(queryClient, () => {
      items = Object.values(useCalendarQuery(WIDER).calendarData).flat();
    });

    expect(queryClient.getQueryState(rangeKeyOf(WIDER))?.fetchStatus).toBe("fetching");
    act(() => writes.delete());
    await settle();

    await act(async () => {
      await vi.waitFor(() => expect(items).toEqual(server));
    });
    view.unmount();
  });

  it("rereads every range once two overlapping writes settle, the first failing", async () => {
    const failing = deferred<never>();
    const landing = deferred<{ success: true }>();
    let server = PAGE_ITEMS;
    let items: PlannedItemFromQuery[] = [];

    queryClient.setMutationDefaults([["calendar", "deleteItem"]], {
      mutationFn: () => failing.promise,
    });
    queryClient.setMutationDefaults([["calendar", "editItem"]], {
      mutationFn: () => landing.promise,
    });
    readRange.mockImplementation(async () => server);
    ({ unmount } = renderHookWithClient(queryClient, () => {
      mutations = useCalendarMutations();
      items = Object.values(useCalendarQuery(CALENDAR_PAGE).calendarData).flat();
    }));
    await act(async () => {
      await vi.waitFor(() =>
        expect(queryClient.getQueryState(rangeKeyOf(CALENDAR_PAGE))?.fetchStatus).toBe("idle")
      );
    });

    act(() => {
      mutations.deleteItem("item-0");
      mutations.saveItem("item-2", { title: "Leftovers" });
    });
    await act(async () => {
      failing.reject(new Error("refused"));
      await vi.waitFor(() => expect(queryClient.isMutating()).toBe(1));
    });
    // The server applies the edit only now, after the delete failed.
    server = PAGE_ITEMS.map((item) =>
      item.id === "item-2" ? { ...item, title: "Leftovers" } : item
    );
    await act(async () => {
      landing.resolve({ success: true });
    });
    await settle();

    await act(async () => {
      await vi.waitFor(() => expect(items).toEqual(server));
    });
    expect(queryClient.getQueryState(rangeKeyOf(THIS_WEEK))?.isInvalidated).toBe(true);
  });

  it("keeps both writes started in one tick", async () => {
    mount({ success: true });
    // A rename, then a move, in one handler.
    act(() => {
      mutations.saveItem("item-0", { title: "Leftovers" });
      mutations.moveItem("item-0", "2026-09-24", "Lunch", 0);
    });
    await settle();

    for (const range of [THIS_WEEK, CALENDAR_PAGE]) {
      expect(itemsIn(range)?.find((item) => item.id === "item-0")).toEqual(
        expect.objectContaining({ title: "Leftovers", date: "2026-09-24", slot: "Lunch" })
      );
    }
  });

  it("rereads both ranges after a stale write", async () => {
    mount({ success: true, stale: true });
    act(() => writes.edit());
    await settle();

    expectLanded("edit");
    for (const range of [THIS_WEEK, CALENDAR_PAGE]) {
      expect(queryClient.getQueryState(rangeKey(range.startISO, range.endISO))?.isInvalidated).toBe(
        true
      );
    }
  });
  // Mutations ride a non-streaming batch link, so an answer can land after a newer echo.
  it.each(["move", "edit"] as const)(
    "keeps a newer echo in every range when a %s's answer lands after it",
    async (write) => {
      const answer = deferred<object>();
      const answered = {
        move: payload({ id: "item-0", date: "2026-10-05", slot: "Lunch", version: 2 }),
        edit: payload({ id: "item-0", date: "2026-09-22", title: "Leftovers", version: 2 }),
      };

      queryClient.setMutationDefaults([["calendar", `${write}Item`]], {
        mutationFn: () => answer.promise,
      });
      useSubscriptionMock.mockReset();
      ({ unmount } = renderHookWithClient(queryClient, () => {
        mutations = useCalendarMutations();
        useCalendarSubscription();
      }));
      const onUpdated = useSubscriptionMock.mock.calls.find(
        ([options]) => (options as { name: string }).name === "onItemUpdated"
      )![0] as { onData: (data: unknown) => void };
      const newest = payload({ id: "item-0", date: "2026-09-22", title: "Newest", version: 3 });

      act(() => writes[write]());
      act(() => onUpdated.onData(trackedEvent({ item: newest })));
      await act(async () => answer.resolve({ success: true, item: answered[write] }));
      await settle();

      for (const range of [THIS_WEEK, CALENDAR_PAGE]) {
        expect(itemsIn(range)?.find((item) => item.id === "item-0")).toEqual(
          expect.objectContaining({ title: "Newest", version: 3 })
        );
      }
    }
  );

  it("takes the incoming item when the cached copy has the same version", () => {
    const placed = upsertItemInRange(
      [cachedItem({ id: "item-0", title: "Cached", version: 2 })],
      payload({ id: "item-0", date: "2026-09-22", title: "Incoming", version: 2 }),
      THIS_WEEK
    );

    expect(placed).toEqual([expect.objectContaining({ title: "Incoming", version: 2 })]);
  });
});

describe("a range the cache has not read yet", () => {
  it("starts from the items cached for its days, and keeps them when its own read fails", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // The calendar page widens its range twelve days into the past as it is
    // scrolled, and Offline the wider range can never be read.
    const WIDER = { startISO: "2026-08-26", endISO: CALENDAR_PAGE.endISO };
    let items: PlannedItemFromQuery[] = [];

    queryClient.setQueryData(rangeKey(CALENDAR_PAGE.startISO, CALENDAR_PAGE.endISO), [
      cachedItem({ id: "item-0", date: "2026-09-22" }),
    ]);
    queryClient.setQueryData(rangeKey(THIS_WEEK.startISO, THIS_WEEK.endISO), [
      cachedItem({ id: "item-0", date: "2026-09-22" }),
    ]);
    queryClient.setQueryData(rangeKey("2026-10-12", "2026-10-18"), [
      cachedItem({ id: "item-later", date: "2026-10-14" }),
    ]);

    const { unmount } = renderHookWithClient(queryClient, () => {
      items = Object.values(useCalendarQuery(WIDER).calendarData).flat();
    });

    expect(items.map((item) => item.id)).toEqual(["item-0"]);
    await act(async () => {
      await vi.waitFor(() =>
        expect(queryClient.getQueryState(rangeKey(WIDER.startISO, WIDER.endISO))?.status).toBe(
          "error"
        )
      );
    });
    expect(items.map((item) => item.id)).toEqual(["item-0"]);
    unmount();
  });
});
