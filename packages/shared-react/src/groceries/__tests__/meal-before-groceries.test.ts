/** What a grocery write builds on (its Planned Meal, the Undo of a clear) reaches the server first, live and Queued: the real plan and
 * grocery writes and Outbox link, over tRPC's own client and a server that notes what reaches it. */
import type { TRPCClient, TRPCLink } from "@trpc/client";
import { act, renderHook } from "@testing-library/react";
import { createTRPCClient, TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@norish/trpc/client";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OfflineEngine } from "../../offline/engine";
import type { GroceriesData } from "../types";
import { useCalendarMutations } from "../../calendar/use-calendar-mutations";
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { MUTATION_SEND_TIMEOUT_MS } from "../../offline/outbox-link";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { PANTRY_WRITES_SCOPE } from "../../offline/write-scopes";
import { useGroceriesMutations } from "../use-groceries-mutations";
import { useStoresMutations } from "../use-stores-mutations";
import { createMockGroceriesData, createMockGrocery } from "./test-utils";

const trpc = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({ units: {} }),
}));
vi.mock("../../reader/use-permissions", () => ({
  usePermissions: <T>(select: (permissions: { householdId: string; planSharers: [] }) => T) =>
    select({ householdId: "h1", planSharers: [] }),
}));
vi.mock("../../trpc", () => ({ useTRPC: () => trpc.current }));

const PLAN = "calendar.createItem";
const CREATE = "groceries.create";

describe("groceries added for a meal just planned", () => {
  let engine: OfflineEngine;
  let online: (path: string) => boolean;
  /** What reached the server, in order; its answer to the `held` write waits for `answer`. */
  let arrived: Array<{ path: string; input: unknown }>;
  let answer: PromiseWithResolvers<void>;
  let held: string;
  /** The server's answer to a path, over the usual one. */
  let answers: Record<string, unknown>;
  let transport: TRPCClient<AppRouter>;

  beforeEach(async () => {
    online = () => true;
    arrived = [];
    held = PLAN;
    answers = {};
    answer = Promise.withResolvers();
    engine = createOfflineEngine({
      storage: createMemoryStorage(),
      replayHeaderValue: "test-outbox",
      probeUrl: () => "/",
      buster: "test",
      calendarRanges: () => [],
    });
    engine.queryClient.setQueryData<unknown>(householdQueryKey(), { household: { id: "h1" } });
    await engine.cache.reconcileIdentity({ sessionUserId: "u1", isOffline: false });
    const server: TRPCLink<AppRouter> =
      () =>
      ({ op }) =>
        observable((observer) => {
          if (!online(op.path)) {
            observer.error(TRPCClientError.from(new TypeError("Failed to fetch")));

            return;
          }
          arrived.push({ path: op.path, input: op.input });
          void (op.path === held ? answer.promise : Promise.resolve()).then(() =>
            observer.next({
              result: {
                type: "data",
                data: answers[op.path] ?? {
                  ids: ["g"],
                  added: { shareIds: ["s"], unamounted: [] },
                  put: [{ id: "g", amount: 200 }],
                },
              },
            })
          );
        });

    transport = createTRPCClient<AppRouter>({ links: [engine.outboxLink, server] });
    const proxy = createTRPCOptionsProxy<AppRouter>({
      client: transport,
      queryClient: engine.queryClient,
    });

    trpc.current = proxy;
    engine.queryClient.setQueryData<unknown>(proxy.permissions.get.queryKey(), {
      householdId: "h1",
      recipeSharers: [],
      planSharers: [],
    });
    engine.queryClient.setQueryData<GroceriesData>(
      proxy.groceries.list.queryKey(),
      createMockGroceriesData([])
    );
  });

  function planAndAdd() {
    const { result } = renderHook(
      () => ({ calendar: useCalendarMutations(), groceries: useGroceriesMutations() }),
      { wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()) }
    );
    let id = "";

    act(() => {
      id = result.current.calendar.planRecipe("2026-12-28", "Dinner", "r1", 4)!.id;
      void result.current.groceries.createGroceriesFromData([
        { name: "rice", amount: 200, unit: "g", plannedMeal: { id, servings: 4, mealServings: 4 } },
      ]);
    });

    return id;
  }
  const recoveryOf = () =>
    engine.createRecovery({
      transport,
      verifySession: async () => "match",
      currentHousehold: async () => "h1",
      refetchActiveQueries: async () => {},
      topUp: async () => {},
    });
  const paths = () => arrived.map(({ path }) => path);
  const queued = () => engine.outbox.forOwner("u1", "pending");
  const settled = () =>
    act(() => vi.waitFor(() => expect(engine.queryClient.isMutating()).toBe(0)));

  it("are sent with the meal once the plan is answered", async () => {
    const id = planAndAdd();

    await act(() => vi.waitFor(() => expect(paths()).toContain(PLAN)));
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(paths()).toEqual([PLAN]);

    answer.resolve();
    await settled();
    expect(paths()).toEqual([PLAN, CREATE]);
    expect(arrived[1]!.input).toMatchObject([
      { plannedMeal: { id, servings: 4, mealServings: 4 } },
    ]);
  });

  it("are Queued behind the plan offline", async () => {
    online = () => false;
    planAndAdd();
    await settled();
    expect((await queued()).map(({ path }) => path)).toEqual([PLAN, CREATE]);
  });

  it("are Queued behind a plan still waiting, though the server is back", async () => {
    online = (path) => path !== PLAN;
    planAndAdd();
    await settled();
    expect(arrived).toEqual([]);
    expect((await queued()).map(({ path }) => path)).toEqual([PLAN, CREATE]);
  });

  it.each([
    ["servings set from its toast", "editItem"],
    ["an edit", "editItem"],
    ["a move", "moveItem"],
    ["a delete", "deleteItem"],
  ])(
    "a plan still waiting has %s Queued behind it, though the server is back",
    async (what, path) => {
      online = (sent) => sent !== PLAN;
      const range = { startISO: "2026-12-28", endISO: "2026-12-29" };

      engine.queryClient.setQueryData(
        (
          trpc.current as ReturnType<typeof createTRPCOptionsProxy<AppRouter>>
        ).calendar.listItems.queryKey(range),
        []
      );
      const { result } = renderHook(() => useCalendarMutations(), {
        wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
      });
      let meal!: NonNullable<ReturnType<typeof result.current.planRecipe>>;

      act(() => void (meal = result.current.planRecipe("2026-12-28", "Dinner", "r1", 4)!));
      await settled();
      act(() => {
        if (path === "moveItem") result.current.moveItem(meal.id, "2026-12-29", "Dinner");
        else if (path === "deleteItem") result.current.deleteItem(meal.id);
        else if (what === "an edit") result.current.saveItem(meal.id, { servings: 6 });
        else void result.current.savePlannedServings(meal, 6);
      });
      await settled();

      expect(arrived).toEqual([]);
      expect(await queued()).toMatchObject([
        { path: PLAN },
        { path: `calendar.${path}`, input: { itemId: meal.id, version: 1 } },
      ]);
    }
  );

  it.each<[string, (m: ReturnType<typeof useGroceriesMutations>) => void]>([
    ["one line", (m) => void m.createGrocery("milk")],
    ["several at once", (m) => void m.createGroceriesFromData([{ name: "milk" }, { name: "tea" }])],
  ])("have a delete wait for the add of %s, though the server answers the rest", async (_, add) => {
    held = CREATE;
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
    });
    const list = (
      trpc.current as ReturnType<typeof createTRPCOptionsProxy<AppRouter>>
    ).groceries.list.queryKey();

    act(() => add(result.current));
    await act(() => vi.waitFor(() => expect(paths()).toEqual([CREATE])));
    const [line] = engine.queryClient.getQueryData<GroceriesData>(list)!.groceries;

    act(() => result.current.deleteGroceries([line!.id]));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(paths()).toEqual([CREATE]);
    answer.resolve();
    await settled();
    expect(paths()).toEqual([CREATE, "groceries.delete"]);
  });

  /** Adds rice for a meal planned before. */
  function addForMeal(options?: { afterPantry?: boolean }) {
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
    });
    const plannedMeal = { id: "m1", servings: 4, mealServings: 4 };

    act(() => {
      void result.current
        .createGroceriesFromData([{ name: "rice", amount: 200, unit: "g", plannedMeal }], options)
        .catch(() => {});
    });
  }

  it("are undone offline at once, ahead of the writes made after it", async () => {
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
    });
    const list = (
      trpc.current as ReturnType<typeof createTRPCOptionsProxy<AppRouter>>
    ).groceries.list.queryKey();
    const names = () =>
      engine.queryClient.getQueryData<GroceriesData>(list)!.groceries.map(({ name }) => name);

    engine.queryClient.setQueryData<GroceriesData>(
      list,
      createMockGroceriesData([createMockGrocery({ id: "bread", name: "bread" })])
    );
    const added = await act(() =>
      result.current.addForMeals([
        {
          name: "rice",
          amount: 200,
          unit: "g",
          plannedMeal: { id: "m1", servings: 4, mealServings: 4 },
        },
      ])
    );

    expect(names()).toEqual(["rice", "bread"]);
    online = () => false;
    act(() => result.current.undoMealAdd(added!));
    act(() => result.current.deleteGroceries(["bread"]));
    await settled();
    expect(names()).toEqual([]);
    expect(paths()).toEqual([CREATE]);
    expect(await queued()).toMatchObject([
      { path: "groceries.undoAdd", input: { shareIds: ["s"], unamounted: [] } },
      { path: "groceries.delete" },
    ]);
  });

  describe("a line that a queued Undo of a clear shows again", () => {
    const UNDO = "groceries.undoClear";

    type Writes = ReturnType<typeof useGroceriesMutations> &
      ReturnType<typeof useStoresMutations> &
      ReturnType<typeof useCalendarMutations>;

    /** Lists bread in a Store, beside a Planned Meal. */
    function open() {
      const adapter = fakePlatformAdapter();
      const proxy = trpc.current as ReturnType<typeof createTRPCOptionsProxy<AppRouter>>;
      const { result } = renderHook(
        (): Writes => ({
          ...useGroceriesMutations(),
          ...useStoresMutations(),
          ...useCalendarMutations(),
        }),
        { wrapper: createTestWrapper(engine.queryClient, adapter) }
      );

      engine.queryClient.setQueryData<unknown>(
        proxy.calendar.listItems.queryKey({ startISO: "2026-12-28", endISO: "2026-12-29" }),
        [{ id: "m1", householdId: "h1", date: "2026-12-28", slot: "Dinner", version: 1 }]
      );
      engine.queryClient.setQueryData<unknown>(proxy.stores.list.queryKey(), [
        { id: "bakery", version: 2, aisles: [] },
      ]);
      engine.queryClient.setQueryData<GroceriesData>(
        proxy.groceries.list.queryKey(),
        createMockGroceriesData([
          createMockGrocery({ id: "bread", name: "bread", storeId: "bakery", version: 1 }),
        ])
      );

      return {
        result,
        undo: () => act(() => vi.mocked(adapter.toast.show).mock.lastCall![0].onActionPress!()),
      };
    }

    it.each<[string, (m: Writes) => void]>([
      ["groceries.delete", (m) => m.deleteGroceries(["bread"])],
      ["groceries.toggle", (m) => m.toggleGroceries(["bread"], true)],
      ["groceries.clear", (m) => m.clearGroceries()],
      ["groceries.create", (m) => void m.createGrocery("bread")],
      ["stores.delete", (m) => m.deleteStore("bakery", true)],
      ["calendar.deleteItem", (m) => m.deleteItem("m1")],
    ])(
      "has a %s made before Replay sent after the Undo, though the server is back",
      async (path, write) => {
        const { result, undo } = open();

        act(() => result.current.clearGroceries());
        await settled();
        online = () => false;
        undo();
        await settled();
        online = () => true;
        act(() => write(result.current));
        await settled();
        expect(paths()).toEqual(["groceries.clear"]);
        expect((await queued()).map((entry) => entry.path)).toEqual([UNDO, path]);
        await recoveryOf().recover();
        expect(paths()).toEqual(["groceries.clear", UNDO, path]);
      }
    );

    it.each<[string, (m: Writes) => void]>([
      ["stores.delete", (m) => m.deleteStore("bakery", true)],
      ["calendar.deleteItem", (m) => m.deleteItem("m1")],
    ])("has a %s wait for an Undo still unanswered", async (path, write) => {
      const { result, undo } = open();

      act(() => result.current.clearGroceries());
      await settled();
      held = UNDO;
      answers[UNDO] = { restoredGroceries: [], updatedGroceries: [], deletedIds: [] };
      undo();
      act(() => write(result.current));
      await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
      expect(paths()).toEqual(["groceries.clear", UNDO]);
      answer.resolve();
      await settled();
      expect(paths()).toEqual(["groceries.clear", UNDO, path]);
    });

    it("has a second Undo sent after it, though the server is back", async () => {
      const { result, undo } = open();

      act(() => result.current.clearGroceries());
      await settled();
      online = () => false;
      undo();
      await settled();
      online = () => true;
      undo();
      await settled();
      expect(paths()).toEqual(["groceries.clear"]);
      expect((await queued()).map((entry) => entry.path)).toEqual([UNDO, UNDO]);
      await recoveryOf().recover();
      expect(paths()).toEqual(["groceries.clear", UNDO, UNDO]);
    });

    it("comes back before the meal goes, beside an add for it that waits its turn", async () => {
      const { result, undo } = open();
      const turn = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

      held = "groceries.toggle";
      answers[UNDO] = { restoredGroceries: [], updatedGroceries: [], deletedIds: [] };
      act(() => result.current.toggleGroceries(["bread"], true));
      addForMeal();
      await turn();
      act(() => result.current.clearGroceries());
      undo();
      await turn();
      act(() => result.current.deleteItem("m1"));
      await turn();
      answer.resolve();
      await settled();
      expect(paths()).toEqual([
        "groceries.toggle",
        CREATE,
        "groceries.clear",
        UNDO,
        "calendar.deleteItem",
      ]);
    });

    it.each([
      ["tells that nothing came back", [], false, 1],
      ["tells nothing where a line came back", [{ id: "bread" }], false, 0],
      ["tells nothing where the clear was refused, as its lines never left", [], true, 0],
    ])("%s once Replay sent the Undo", async (_, restoredGroceries, stale, times) => {
      const onNothingRestored = vi.fn();
      const recovery = recoveryOf();
      const { result, undo } = open();

      recovery.subscribeNothingRestored(onNothingRestored);
      answers = {
        "groceries.clear": { success: true, stale },
        [UNDO]: { restoredGroceries, updatedGroceries: [], deletedIds: [] },
      };
      online = () => false;
      act(() => result.current.clearGroceries());
      undo();
      await settled();
      online = () => true;
      await recovery.recover();
      expect(paths()).toEqual(["groceries.clear", UNDO]);
      expect(onNothingRestored).toHaveBeenCalledTimes(times);
    });
  });

  describe("whose servings were just changed", () => {
    const EDIT = "calendar.editItem";
    const meal = { id: "m1", householdId: "h1", date: "2026-12-28", servings: 4, version: 1 };

    /** Sets the meal to 6 servings, then adds rice for them. */
    function changeAndAdd() {
      const { result } = renderHook(
        () => ({ calendar: useCalendarMutations(), groceries: useGroceriesMutations() }),
        { wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()) }
      );

      act(() => void result.current.calendar.savePlannedServings(meal, 6));

      return () =>
        act(() => {
          void result.current.groceries.addForMeals([
            {
              name: "rice",
              amount: 300,
              unit: "g",
              plannedMeal: { id: "m1", servings: 6, mealServings: 6 },
            },
          ]);
        });
    }

    it("are sent once the change is answered", async () => {
      held = EDIT;
      changeAndAdd()();
      await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
      expect(paths()).toEqual([EDIT]);
      answer.resolve();
      await settled();
      expect(paths()).toEqual([EDIT, CREATE]);
      expect(arrived[1]!.input).toMatchObject([{ plannedMeal: { servings: 6, mealServings: 6 } }]);
    });

    it("are Queued behind a change still waiting, though the server is back", async () => {
      online = (path) => path !== EDIT;
      const add = changeAndAdd();

      await settled();
      add();
      await settled();
      expect(arrived).toEqual([]);
      expect(await queued()).toMatchObject([
        { path: EDIT, input: { itemId: "m1", servings: 6 } },
        { path: CREATE, input: [{ plannedMeal: { id: "m1", servings: 6, mealServings: 6 } }] },
      ]);
    });

    it.each([
      ["taken", false, []],
      ["refused, as another device changed it first", true, [EDIT]],
    ])("are replayed after the change, once, whether that is %s", async (_, stale, conflicted) => {
      online = () => false;
      changeAndAdd()();
      await settled();
      expect((await queued()).map(({ path }) => path)).toEqual([EDIT, CREATE]);
      online = () => true;
      answers[EDIT] = { success: true, stale };
      const recovery = recoveryOf();

      await recovery.recover();
      await recovery.recover();
      expect(paths()).toEqual([EDIT, CREATE]);
      // The server brings the lines to the servings the meal has there.
      expect(arrived[1]!.input).toMatchObject([{ plannedMeal: { servings: 6, mealServings: 6 } }]);
      const left = await engine.outbox.forOwner("u1");

      expect(left.map(({ path, status }) => [path, status])).toEqual(
        conflicted.map((path) => [path, "conflicted"])
      );
    });
  });

  it("are stored at once while Offline, as one grocery is, though the server takes them and is silent", async () => {
    const { result } = renderHook(
      () => ({ calendar: useCalendarMutations(), groceries: useGroceriesMutations() }),
      { wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()) }
    );
    const meal = { id: "m1", householdId: "h1", date: "2026-12-28", servings: 4, version: 1 };
    const plannedMeal = { id: "m1", servings: 6, mealServings: 6 };

    engine.setOffline(true);
    act(() => {
      result.current.groceries.createGrocery("bread");
      const saved = result.current.calendar.savePlannedServings(meal, 6).then(() => true);

      void result.current.groceries.addForMeals(
        [{ name: "rice", amount: 300, unit: "g", plannedMeal }],
        saved
      );
    });
    // Well within the time a send is given.
    await settled();
    expect(arrived).toEqual([]);
    expect((await queued()).map(({ path }) => path)).toEqual([CREATE, "calendar.editItem", CREATE]);

    engine.setOffline(false);
    answer.resolve();
    await recoveryOf().recover();
    expect(paths()).toEqual([CREATE, "calendar.editItem", CREATE]);
  });

  it("don't wait for a Pantry write they have nothing to do with", async () => {
    await engine.outbox.enqueue({
      id: "pantry",
      ownerId: "u1",
      householdId: "h1",
      path: "pantry.saveFood",
      input: {},
      entityId: null,
      operationId: null,
      headers: {},
    });
    addForMeal();
    await settled();
    expect(paths()).toEqual([CREATE]);
  });

  it("wait for the Pantry's save too where they are part of it", async () => {
    const save = Promise.withResolvers<void>();

    void engine.queryClient
      .getMutationCache()
      .build(engine.queryClient, { scope: PANTRY_WRITES_SCOPE, mutationFn: () => save.promise })
      .execute(undefined);
    addForMeal({ afterPantry: true });
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(paths()).toEqual([]);

    save.resolve();
    await settled();
    expect(paths()).toEqual([CREATE]);
  });

  it("go out where the Outbox can't be read", async () => {
    vi.spyOn(engine.outbox, "forOwner").mockRejectedValue(new Error("unreadable"));
    addForMeal();
    await settled();
    expect(paths()).toEqual([CREATE]);
  });

  it("are Queued once the server leaves them unanswered, as they hold up the writes after", async () => {
    held = CREATE;
    vi.useFakeTimers();
    try {
      addForMeal();
      await act(() => vi.advanceTimersByTimeAsync(MUTATION_SEND_TIMEOUT_MS));
      expect((await queued()).map(({ path }) => path)).toEqual([CREATE]);
    } finally {
      vi.useRealTimers();
    }
  });
});
