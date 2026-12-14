/** The Pantry's writes and events together over the app's own engine, where a server that folds as
 * the router does answers, refuses or is out of reach: the screen ends on what the server holds. */
import type { inferRouterInputs } from "@trpc/server";
import { createElement } from "react";
import { QueryObserver } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { AppRouter } from "@norish/trpc/client";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OfflineEngine } from "../../offline/engine";
import type { Recovery } from "../../offline/recovery";
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { OfflineController } from "../../offline/react/offline-controller";
import { useRecovery } from "../../offline/react/recovery-context";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { usePantryMutations } from "../use-pantry-mutations";
import { usePantrySubscription } from "../use-pantry-subscription";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient, savesOf } from "./test-utils";

type Inputs = inferRouterInputs<AppRouter>["pantry"];
type Path = "addFood" | "saveFood";
type Procedures = { [P in Path]: (input: Inputs[P]) => Promise<unknown> };

const PANTRY_KEY = vi.hoisted(() => ["pantry", "entries"]);
const events = vi.hoisted(() => ({}) as Record<string, (payload: unknown) => void>);
const sends = vi.hoisted(() => ({ addFood: vi.fn(), saveFood: vi.fn() }));
/** The raw client Replay sends through: the server itself. */
const transport = vi.hoisted(() => ({ current: {} }));

vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({ units: {} }),
}));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../../realtime", () => ({
  useKeepsCurrent: () => undefined,
  useRealtimeSubscription: (event: string, { onEvent }: { onEvent: (p: unknown) => void }) => {
    events[event] = onEvent;
  },
}));
vi.mock("../../trpc", () => {
  const procedure = (name: Path) => ({
    mutationOptions: (options?: object) => ({
      ...options,
      mutationKey: [["pantry", name]],
      mutationFn: sends[name],
    }),
  });
  const path = (key: string) => ({
    pathKey: () => [key],
    pathFilter: () => ({ queryKey: [key] }),
  });

  return {
    useTRPCClient: () => transport.current,
    useTRPC: () => ({
      households: {
        get: {
          queryOptions: () => ({
            queryKey: householdQueryKey(),
            queryFn: async () => ({ household: { id: "h1" } }),
          }),
        },
      },
      pantry: {
        pathKey: () => [["pantry"]],
        entries: { queryKey: () => PANTRY_KEY },
        suggestions: { queryKey: () => ["pantry", "suggestions"] },
        addFood: procedure("addFood"),
        saveFood: procedure("saveFood"),
        onAdded: "added",
        onUpdated: "updated",
        onRemoved: "removed",
      },
      library: { list: path("library") },
      cookbooks: { recipes: path("cookbooks") },
    }),
  };
});

const MILK = createMockPantryIngredient({
  id: "milk",
  ingredientId: "i-milk",
  name: "milk",
  amount: 1,
  unit: "liter",
  expiryDate: "2026-12-18",
});
const LATER = { ...MILK, id: "later", expiryDate: "2026-12-22" };
const SALT = createMockPantryIngredient({
  id: "salt",
  ingredientId: "i-salt",
  name: "salt",
  amount: 1,
});
const PICKED_MILK = { ingredientId: "i-milk", name: "milk" };

/** Answered with a 500, so no Outbox takes it. */
const refused = () => Object.assign(new Error("500"), { data: { httpStatus: 500 } });
const unreachable = () => TRPCClientError.from(new TypeError("Failed to fetch"));

describe("the Pantry's writes and events together", () => {
  let engine: OfflineEngine;
  let server: ReturnType<typeof fakePantryServer>;
  let online: boolean;
  let recovery: Recovery;
  /** What the next sends of a procedure wait for, in order, before the server has them. */
  let gates: Record<Path, Promise<void>[]>;
  let unsubscribe: () => void;

  afterEach(() => unsubscribe());

  beforeEach(async () => {
    online = true;
    gates = { addFood: [], saveFood: [] };
    engine = createOfflineEngine({
      storage: createMemoryStorage(),
      replayHeaderValue: "test-outbox",
      probeUrl: () => "/",
      buster: "test",
      calendarRanges: () => [],
    });
    engine.queryClient.setQueryData<unknown>(householdQueryKey(), { household: { id: "h1" } });
    await engine.cache.reconcileIdentity({ sessionUserId: "u1", isOffline: false });
    const link = engine.outboxLink({});

    const route = <P extends Path>(path: P) => {
      sends[path].mockReset();
      sends[path].mockImplementation(
        (input: Inputs[P]) =>
          new Promise((resolve, reject) =>
            link({
              op: {
                id: 1,
                type: "mutation",
                path: `pantry.${path}`,
                input,
                context: {},
                signal: null,
              },
              next: () =>
                observable((observer) => {
                  const procedures: Procedures = server;
                  const gate =
                    gates[path].shift() ??
                    (online ? Promise.resolve() : Promise.reject(unreachable()));

                  void gate
                    .then(() => procedures[path](input))
                    .then(
                      (data) => observer.next({ result: { type: "data", data } }),
                      (error) => observer.error(error)
                    );
                }),
            }).subscribe({
              next: ({ result }) => resolve("data" in result ? result.data : undefined),
              error: reject,
            })
          )
      );
    };

    route("addFood");
    route("saveFood");
  });

  const rows = () => engine.queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)!;
  const row = (id: string) => rows().find((held) => held.id === id);
  const reads = vi.fn();

  /** A screen that shows the Pantry. */
  function watch() {
    unsubscribe = new QueryObserver(engine.queryClient, {
      queryKey: PANTRY_KEY,
      queryFn: reads,
      staleTime: Infinity,
    }).subscribe(() => undefined);
  }

  async function open(held: PantryIngredientDto[] | undefined) {
    server = fakePantryServer(held ?? []);
    transport.current = {
      pantry: {
        addFood: { mutate: server.addFood },
        saveFood: { mutate: server.saveFood },
      },
    };
    engine.queryClient.setQueryData(PANTRY_KEY, held);
    reads.mockReset();
    reads.mockImplementation(async () => server.rows());
    const controlled = {
      ...engine,
      createWarmSet: () => ({ topUp: async () => "complete" as const, inspect: vi.fn() }),
    };
    const connectivity = {
      isLive: true,
      isOffline: false,
      probeNow: () => undefined,
      subscribeLiveProbes: () => () => undefined,
    };
    const getSessionUserId = async () => "u1";
    const Providers = createTestWrapper(engine.queryClient, fakePlatformAdapter());
    const { result } = renderHook(
      () => {
        recovery = useRecovery();
        usePantrySubscription();

        return usePantryMutations();
      },
      {
        wrapper: ({ children }) =>
          createElement(
            Providers,
            null,
            createElement(OfflineController, {
              engine: controlled,
              getSessionUserId,
              sessionUserId: "u1",
              connectivity,
              wsStatus: "connected",
              children,
            })
          ),
      }
    );

    await act(() => vi.waitFor(() => expect(recovery.isSyncing()).toBe(false)));
    if (held) watch();

    return result.current;
  }

  /** Holds the next send of `path` until the test lets it through to the server, or fails it. */
  function hold(path: Path) {
    const gate = Promise.withResolvers<void>();

    gates[path].push(gate.promise);

    return {
      answer: () => act(async () => gate.resolve()),
      fail: () => act(async () => gate.reject(refused())),
    };
  }
  const deliver = (event: "added" | "updated", id: string) =>
    act(async () => events[event]!({ item: server.rows().find((held) => held.id === id) }));
  const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));
  const settled = async () => {
    await vi.waitFor(() => expect(engine.queryClient.isMutating()).toBe(0));
    await tick();
  };
  /** Holds the next read of the Pantry, which answers with what the server holds now. */
  function holdRead() {
    const gate = Promise.withResolvers<void>();
    const held = server.rows();

    reads.mockImplementationOnce(() => gate.promise.then(() => held));

    return () => act(async () => gate.resolve());
  }
  const entries = () => engine.outbox.forOwner("u1");
  const queued = () => engine.outbox.forOwner("u1", "pending");
  /** A Live verdict drains the queue, as the apps' Recovery does. */
  const recover = async () => {
    await act(() => recovery.recover("queued"));
    await settled();
  };

  it.each(["fails", "is stale"])(
    "an edit that %s lets no late update bring back what a later write is removing",
    async (how) => {
      const pantry = await open([MILK, SALT]);
      const edit = hold("saveFood");
      const remove = hold("saveFood");

      act(() => pantry.savePantryFood(savesOf.edit(row("milk")!, { amount: 8 })));
      act(() => pantry.savePantryFood(savesOf.remove(row("salt")!)));
      if (how === "fails") await edit.fail();
      else {
        server.change("milk", { amount: 5 });
        await edit.answer();
      }
      await deliver("updated", "salt");
      await tick();
      expect(row("salt")).toBeUndefined();
      expect(reads).not.toHaveBeenCalled();

      await remove.answer();
      await settled();
      expect(rows()).toEqual(server.rows());
      expect(row("salt")).toBeUndefined();
    }
  );

  it.each<[string, PantryFoodSaveInput]>([
    ["removal", savesOf.remove(LATER, MILK)],
    ["use-up", savesOf.useUp(MILK)],
    ["folding edit", savesOf.edit(MILK, { expiryDate: "2026-12-22" })],
  ])("a housemate's update during a %s that then fails is shown", async (_, save) => {
    const pantry = await open([LATER, MILK]);
    const sent = hold("saveFood");

    act(() => pantry.savePantryFood(save));
    expect(row("milk")).toBeUndefined();
    server.change("milk", { amount: 5 });
    await deliver("updated", "milk");
    expect(row("milk")).toBeUndefined();
    await sent.fail();
    await settled();

    expect(row("milk")).toMatchObject({ amount: 5, version: 2 });
    expect(rows()).toEqual(server.rows());
  });

  it("shows updates of an entry shown as used up that the server kept as run out", async () => {
    const pantry = await open([MILK, LATER]);
    const usedUp = hold("saveFood");

    // A housemate took the other entry out, which this screen is yet to hear.
    server.drop(["later"]);
    act(() => pantry.savePantryFood(savesOf.useUp(row("milk")!)));
    await usedUp.answer();
    server.change("milk", { amount: 4, runOut: false });
    await deliver("updated", "milk");
    await settled();

    expect(row("milk")).toMatchObject({ amount: 4, runOut: false, version: 3 });
    expect(rows()).toEqual(server.rows());
  });

  it("an entry the server said is gone stays gone when an earlier echo lands", async () => {
    const pantry = await open([MILK]);
    const echo = { item: { ...MILK } };

    act(() => pantry.savePantryFood(savesOf.remove(row("milk")!)));
    await settled();
    await act(async () => events.updated!(echo));
    await tick();

    expect(rows()).toEqual([]);
  });

  it("a restock whose removal of the run-out entry was missed leaves only itself, offline too", async () => {
    const ranOut = { ...MILK, runOut: true, expiryDate: null };
    const pantry = await open([ranOut]);
    const restocked = { ...MILK, id: "theirs", amount: 3 };

    server.drop(["milk"]);
    server.put(restocked);
    // No word of what it replaced, as before this was one event.
    await deliver("added", "theirs");
    expect(rows()).toEqual([restocked]);

    online = false;
    act(() => pantry.savePantryFood(savesOf.useUp(row("theirs")!)));
    await settled();
    expect(rows()).toMatchObject([{ id: "theirs", amount: 3, runOut: true }]);
  });

  it("an add a housemate's restock took in shows their entry as stored, so no edit is of a blank", async () => {
    const pantry = await open([{ ...MILK, runOut: true, expiryDate: null }]);
    const theirs = { ...MILK, id: "theirs", userId: "u2", amount: 3 };

    server.drop(["milk"]);
    server.put(theirs);
    const answerRead = holdRead();

    await act(async () => {
      await pantry.addPantryIngredient(PICKED_MILK, "milk");
    });
    expect(rows()).toEqual([theirs]);

    online = false;
    act(() => pantry.savePantryFood(savesOf.edit(row("theirs")!, { unit: null })));
    await answerRead();
    await settled();
    await recover();
    expect(server.rows()).toMatchObject([{ id: "theirs", amount: 3 }]);
  });

  it("an add answered after a change of household leaves the new one's Pantry as it is", async () => {
    const pantry = await open([]);
    const add = hold("addFood");

    act(() => void pantry.addPantryIngredient(PICKED_MILK, "milk"));
    await tick();
    act(
      () =>
        void engine.queryClient.setQueryData<unknown>(householdQueryKey(), {
          household: { id: "h2" },
        })
    );
    // The change of household clears the cache, and the new one's Pantry is read.
    await tick();
    act(() => void engine.queryClient.setQueryData(PANTRY_KEY, [SALT]));
    const answerRead = holdRead();

    await add.answer();
    await settled();
    expect(rows()).toEqual([SALT]);
    await answerRead();
  });

  it("an add answered with an entry not shown leaves it out while a later write may be of it", async () => {
    const pantry = await open([MILK]);
    const add = hold("addFood");
    const remove = hold("saveFood");

    act(() => void pantry.addPantryIngredient(PICKED_MILK, "milk", { amount: 2, unit: "liter" }));
    act(() => pantry.savePantryFood(savesOf.remove(...rows())));
    await add.answer();
    expect(rows()).toEqual([]);
    await remove.answer();
    await settled();
    expect(rows()).toEqual(server.rows());
  });

  it("a run-out entry heard of late leaves the food at home as it is, and is asked about", async () => {
    await open([MILK]);
    await act(async () =>
      events.updated!({ item: { ...LATER, runOut: true, expiryDate: null, version: 2 } })
    );
    expect(rows()).toEqual([MILK]);
    await settled();
    expect(reads).toHaveBeenCalledOnce();
  });

  it("a restock heard used up before it was heard of leaves one run-out entry, and is asked about", async () => {
    const ranOut = { ...MILK, runOut: true, expiryDate: null };
    const restocked = { ...MILK, id: "theirs" };
    const usedUp = { ...restocked, runOut: true, expiryDate: null, version: 2 };

    await open([ranOut]);
    server.drop(["milk"]);
    server.put(usedUp);
    await act(async () => events.updated!({ item: usedUp, removedIds: [] }));
    expect(rows()).toEqual([usedUp]);
    expect(reads).toHaveBeenCalledOnce();
    await act(async () => events.added!({ item: restocked, removedIds: ["milk"] }));
    await settled();
    expect(rows()).toEqual([usedUp]);
  });

  it("a late addition whose removal follows does not take the food's run-out entry with it", async () => {
    const usedUp = { ...MILK, runOut: true, expiryDate: null, version: 2 };

    await open([MILK]);
    server.change("milk", { runOut: true, expiryDate: null });
    // LATER was added, then used up, before the milk was.
    await act(async () => events.updated!({ item: usedUp, removedIds: [] }));
    expect(reads).not.toHaveBeenCalled();
    await act(async () => events.added!({ item: LATER, removedIds: [] }));
    await act(async () => events.removed!({ itemId: "later" }));
    await settled();
    expect(rows()).toEqual([usedUp]);
  });

  it("a refused add leaves nothing behind once the Pantry is read again", async () => {
    const pantry = await open([SALT]);
    const add = hold("addFood");

    act(() => void pantry.addPantryIngredient(PICKED_MILK, "milk"));
    expect(rows()).toHaveLength(2);
    await add.fail();
    await settled();

    expect(rows()).toEqual([SALT]);
  });

  it("an add's echo during its removal brings it back neither then nor after", async () => {
    const pantry = await open([]);

    await act(async () => {
      await pantry.addPantryIngredient(PICKED_MILK, "milk");
    });
    const [item] = server.rows();
    const remove = hold("saveFood");

    act(() => pantry.savePantryFood(savesOf.remove(item!)));
    await act(async () => events.added!({ item }));
    await tick();
    expect(rows()).toEqual([]);
    await remove.answer();
    await settled();
    await act(async () => events.added!({ item }));
    await tick();
    expect(rows()).toEqual([]);
  });

  it("a housemate's update of an entry Queued as removed is shown, and its removal refused", async () => {
    const pantry = await open([MILK]);

    online = false;
    act(() => pantry.savePantryFood(savesOf.remove(row("milk")!)));
    await settled();
    online = true;
    server.change("milk", { amount: 5 });
    await deliver("updated", "milk");
    expect(reads).not.toHaveBeenCalled();

    await recover();
    expect(await entries()).toMatchObject([{ status: "conflicted" }]);
    expect(rows()).toEqual(server.rows());
    expect(row("milk")?.amount).toBe(5);
  });

  it("a write that fails before one is Queued is read again once that is sent", async () => {
    const pantry = await open([MILK, SALT]);
    const edit = hold("saveFood");

    act(() => pantry.savePantryFood(savesOf.edit(row("milk")!, { amount: 8 })));
    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
    online = false;
    await edit.fail();
    await settled();
    expect(await queued()).toHaveLength(1);
    expect(row("salt")?.amount).toBe(3);
    expect(reads).not.toHaveBeenCalled();

    online = true;
    await recover();
    expect(rows()).toEqual(server.rows());
    expect(rows()).toMatchObject([{ amount: 1 }, { amount: 3 }]);
  });

  it.each(["on screen", "not on screen"])(
    "with the Pantry %s, Queued writes stand unread until the queue drains",
    async (where) => {
      const pantry = await open([MILK, SALT]);
      const queuedAtRead: number[] = [];

      reads.mockImplementation(async () => {
        queuedAtRead.push((await queued()).length);

        return server.rows();
      });
      online = false;
      act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
      await settled();
      online = true;
      // Back online, this one waits behind the salt; a housemate's write then beats it.
      act(() => pantry.savePantryFood(savesOf.edit(row("milk")!, { amount: 8 })));
      await settled();
      server.change("milk", { amount: 5 });
      expect(await queued()).toHaveLength(2);
      expect(rows()).toMatchObject([{ amount: 8 }, { amount: 3 }]);
      expect(reads).not.toHaveBeenCalled();

      if (where === "not on screen") unsubscribe();
      await recover();
      if (where === "not on screen") {
        expect(reads).not.toHaveBeenCalled();
        watch();
        await settled();
      }
      expect(await entries()).toMatchObject([{ status: "conflicted" }]);
      expect(rows()).toEqual(server.rows());
      expect(rows()).toMatchObject([{ amount: 5 }, { amount: 3 }]);
      expect(new Set(queuedAtRead)).toEqual(new Set([0]));
    }
  );

  it("a Pantry not on screen is read again after Queued writes none of which was refused", async () => {
    const pantry = await open([MILK, SALT]);

    online = false;
    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
    await settled();
    online = true;
    unsubscribe();
    server.change("milk", { amount: 5 });
    await recover();
    expect(await entries()).toEqual([]);
    watch();
    await settled();

    expect(rows()).toEqual(server.rows());
    expect(rows()).toMatchObject([{ amount: 5 }, { amount: 3 }]);
  });

  it("a restock made live waits for the use-up Queued before it", async () => {
    const pantry = await open([MILK]);

    online = false;
    act(() => pantry.savePantryFood(savesOf.useUp(row("milk")!)));
    await settled();
    online = true;
    await act(async () => {
      await pantry.addPantryIngredient(PICKED_MILK, "milk", { amount: 2, unit: "liter" });
    });
    await settled();
    expect(server.rows()).toEqual([MILK]);

    await recover();
    expect(await entries()).toEqual([]);
    expect(server.rows()).toMatchObject([{ amount: 2, runOut: false }]);
    expect(rows()).toEqual(server.rows());
  });

  it.each<[string, (added: PantryIngredientDto) => PantryFoodSaveInput, object[]]>([
    ["an edit", (added) => savesOf.edit(added, { amount: 9 }), [{ amount: 9 }]],
    ["a use-up", savesOf.useUp, [{ runOut: true }]],
    ["a removal", (added) => savesOf.remove(added), []],
  ])("%s made live waits for the add Queued before it", async (_, save, left) => {
    const pantry = await open([]);

    online = false;
    await act(async () => {
      await pantry.addPantryIngredient(PICKED_MILK, "milk", { amount: 2 });
    });
    online = true;
    act(() => pantry.savePantryFood(save(rows()[0]!)));
    await settled();
    expect(await queued()).toHaveLength(2);

    await recover();
    expect(await entries()).toEqual([]);
    expect(server.rows()).toMatchObject(left);
    expect(server.rows()).toHaveLength(left.length);
  });

  it("a read begun before the last write settled is not the final state", async () => {
    const pantry = await open([MILK, SALT]);
    const milkEdit = hold("saveFood");
    const saltEdit = hold("saveFood");

    act(() => pantry.savePantryFood(savesOf.edit(row("milk")!, { amount: 8 })));
    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
    await milkEdit.fail();
    // A window focus, or Recovery, reads the Pantry before the salt is stored.
    const answerRead = holdRead();

    act(() => void engine.queryClient.refetchQueries({ queryKey: PANTRY_KEY }));
    await saltEdit.answer();
    await answerRead();
    await settled();

    expect(rows()).toEqual(server.rows());
    expect(rows()).toMatchObject([{ amount: 1 }, { amount: 3 }]);
  });

  it("a write during the read a failed one led to neither loses its change nor that read", async () => {
    const pantry = await open([MILK, SALT]);
    const milkEdit = hold("saveFood");
    const saltEdit = hold("saveFood");

    unsubscribe();
    act(() => pantry.savePantryFood(savesOf.edit(row("milk")!, { amount: 8 })));
    await milkEdit.fail();
    await settled();
    expect(reads).not.toHaveBeenCalled();

    const answerRead = holdRead();

    watch();
    expect(reads).toHaveBeenCalledOnce();
    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
    await answerRead();
    expect(row("salt")?.amount).toBe(3);
    await saltEdit.answer();
    await settled();

    expect(rows()).toEqual(server.rows());
    expect(rows()).toMatchObject([{ amount: 1 }, { amount: 3 }]);
  });

  it("a write made while the one before it is read again keeps its change", async () => {
    const pantry = await open([MILK, SALT]);

    await act(async () => void server.saveFood(savesOf.edit(MILK, { amount: 2 })));
    const answerRead = holdRead();

    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 2 })));
    await vi.waitFor(() => expect(reads).toHaveBeenCalledOnce());
    const second = hold("saveFood");

    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
    await answerRead();
    expect(row("salt")?.amount).toBe(3);
    await second.answer();
    await settled();

    expect(reads).toHaveBeenCalledTimes(2);
    expect(rows()).toEqual(server.rows());
    expect(rows()).toMatchObject([{ amount: 2 }, { amount: 3 }]);
  });

  it("a first read begun before an add was stored is not the final state", async () => {
    const pantry = await open(undefined);
    const answerRead = holdRead();

    watch();
    await act(async () => void (await pantry.addPantryIngredient(PICKED_MILK, "milk")));
    await answerRead();
    await settled();

    expect(rows()).toMatchObject([{ name: "milk" }]);
    expect(rows()).toEqual(server.rows());
  });

  it("a read left running off screen is not the final state", async () => {
    const pantry = await open([SALT]);
    const edit = hold("saveFood");
    const answerRead = holdRead();

    act(() => pantry.savePantryFood(savesOf.edit(row("salt")!, { amount: 3 })));
    act(() => void engine.queryClient.refetchQueries({ queryKey: PANTRY_KEY }));
    unsubscribe();
    await edit.answer();
    await answerRead();
    watch();
    await settled();

    expect(rows()).toMatchObject([{ amount: 3 }]);
    expect(rows()).toEqual(server.rows());
  });
});
