/** The Pantry's writes and events together over the app's own engine, where a server that folds as
 * the router does answers, refuses or is out of reach: the screen ends on what the server holds. */
import { QueryObserver } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OfflineEngine } from "../../offline/engine";
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { runReplayPass } from "../../offline/replay";
import { replayOutboxEntry } from "../../offline/replay-client";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { usePantryMutations } from "../use-pantry-mutations";
import { usePantrySubscription } from "../use-pantry-subscription";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient } from "./test-utils";

type Path = "add" | "edit" | "markUsedUp" | "remove";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);
const events = vi.hoisted(() => ({}) as Record<string, (payload: unknown) => void>);
const sends = vi.hoisted(() => ({
  add: vi.fn(),
  edit: vi.fn(),
  markUsedUp: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../../config", () => ({ useSpellingRules: () => BASE_SPELLING_RULES }));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../../realtime", () => ({
  useKeepsCurrent: () => undefined,
  useRealtimeSubscription: (event: string, { onEvent }: { onEvent: (p: unknown) => void }) => {
    events[event] = onEvent;
  },
}));
vi.mock("../../trpc", () => {
  const procedure = (mutationFn: (input: unknown) => unknown) => ({
    mutationOptions: (options?: object) => ({ ...options, mutationFn }),
  });
  const path = (key: string) => ({
    pathKey: () => [key],
    pathFilter: () => ({ queryKey: [key] }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        list: { queryKey: () => PANTRY_KEY },
        suggestions: { queryKey: () => ["pantry", "suggestions"] },
        add: procedure(sends.add),
        edit: procedure(sends.edit),
        markUsedUp: procedure(sends.markUsedUp),
        remove: procedure(sends.remove),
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
  /** What answers the next sends of a procedure, in order, before the server itself does. */
  let answers: Record<Path, Array<(input: unknown) => Promise<unknown>>>;
  let unsubscribe: () => void;

  afterEach(() => unsubscribe());

  beforeEach(async () => {
    online = true;
    answers = { add: [], edit: [], markUsedUp: [], remove: [] };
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

    for (const path of Object.keys(sends) as Path[]) {
      sends[path].mockReset();
      sends[path].mockImplementation(
        (input: unknown) =>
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
                  const answer =
                    answers[path].shift() ??
                    (online ? server[path] : () => Promise.reject(unreachable()));

                  void answer(input as never).then(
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
    }
  });

  const rows = () => engine.queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)!;
  const row = (id: string) => rows().find((held) => held.id === id);
  const reads = vi.fn();

  async function open(held: PantryIngredientDto[]) {
    server = fakePantryServer(held);
    engine.queryClient.setQueryData(PANTRY_KEY, held);
    reads.mockReset();
    reads.mockImplementation(async () => server.rows());
    unsubscribe = new QueryObserver(engine.queryClient, {
      queryKey: PANTRY_KEY,
      queryFn: reads,
      staleTime: Infinity,
    }).subscribe(() => undefined);
    const { result } = renderHook(
      () => {
        usePantrySubscription();

        return usePantryMutations();
      },
      { wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()) }
    );

    return result.current;
  }

  /** Holds the next send of `path` until the test lets it through to the server, or fails it. */
  function hold(path: Path) {
    const gate = Promise.withResolvers<void>();

    // A write Queued behind another is never sent, so nothing hears its failure.
    gate.promise.catch(() => undefined);
    answers[path].push((input) => gate.promise.then(() => server[path](input as never)));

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
  const queued = () => engine.outbox.forOwner("u1", "pending");
  const replay = () =>
    act(() =>
      runReplayPass({
        store: engine.outbox,
        ownerId: "u1",
        householdId: "h1",
        submit: (entry) =>
          replayOutboxEntry(
            {
              pantry: {
                add: { mutate: server.add },
                edit: { mutate: server.edit },
                markUsedUp: { mutate: server.markUsedUp },
                remove: { mutate: server.remove },
              },
            },
            entry,
            "test-outbox"
          ),
      })
    );

  it.each(["fails", "is stale"])(
    "an edit that %s lets no late update bring back what a later write is removing",
    async (how) => {
      const pantry = await open([MILK, SALT]);
      const edit = hold("edit");
      const remove = hold("remove");

      act(() => pantry.editPantryIngredient("milk", { amount: 8 }));
      act(() => pantry.removePantryFood("salt"));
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

  it.each<[string, Path, (m: ReturnType<typeof usePantryMutations>) => void]>([
    ["removal", "remove", (m) => m.removePantryFood("milk")],
    ["use-up", "markUsedUp", (m) => m.markPantryIngredientUsedUp("milk")],
    ["folding edit", "edit", (m) => m.editPantryIngredient("milk", { expiryDate: "2026-12-22" })],
  ])("a housemate's update during a %s that then fails is shown", async (_, path, write) => {
    const pantry = await open([LATER, MILK]);
    const sent = hold(path);

    act(() => write(pantry));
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
    const usedUp = hold("markUsedUp");

    // A housemate took the other entry out, which this screen is yet to hear.
    server.drop(["later"]);
    act(() => pantry.markPantryIngredientUsedUp("milk"));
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

    act(() => pantry.removePantryFood("milk"));
    await settled();
    await act(async () => events.updated!(echo));
    await tick();

    expect(rows()).toEqual([]);
  });

  it("a refused add leaves nothing behind once the Pantry is read again", async () => {
    const pantry = await open([SALT]);
    const add = hold("add");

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
    const remove = hold("remove");

    act(() => pantry.removePantryFood(item!.id));
    await act(async () => events.added!({ item }));
    await tick();
    expect(rows()).toEqual([]);
    await remove.answer();
    await settled();
    await act(async () => events.added!({ item }));
    await tick();
    expect(rows()).toEqual([]);
  });

  it("a housemate's update of an entry Queued as removed is shown once that is refused", async () => {
    const pantry = await open([MILK]);

    online = false;
    act(() => pantry.removePantryFood("milk"));
    await settled();
    online = true;
    server.change("milk", { amount: 5 });
    await deliver("updated", "milk");
    await tick();
    expect(rows()).toEqual([]);
    expect(reads).not.toHaveBeenCalled();

    await expect(replay()).resolves.toMatchObject({ removed: 0, parked: 1 });
    await vi.waitFor(() => expect(rows()).toEqual(server.rows()));
    expect(row("milk")?.amount).toBe(5);
  });

  it("a failed write's reread waits for the write Queued after it", async () => {
    const pantry = await open([MILK, SALT]);
    const edit = hold("edit");

    act(() => pantry.editPantryIngredient("milk", { amount: 8 }));
    act(() => pantry.editPantryIngredient("salt", { amount: 3 }));
    online = false;
    await edit.fail();
    await settled();
    expect(await queued()).toHaveLength(1);
    expect(row("salt")?.amount).toBe(3);
    expect(reads).not.toHaveBeenCalled();

    online = true;
    await replay();
    await settled();
    expect(rows()).toEqual(server.rows());
    expect(rows()).toMatchObject([{ amount: 1 }, { amount: 3 }]);
  });

  it("no write erases one still Queued, live ones failing or not", async () => {
    const pantry = await open([MILK, SALT]);

    online = false;
    act(() => pantry.editPantryIngredient("salt", { amount: 3 }));
    await settled();
    online = true;
    const failed = hold("edit");

    act(() => pantry.editPantryIngredient("milk", { amount: 8 }));
    act(() => pantry.editPantryIngredient("milk", { amount: 9 }));
    await failed.fail();
    await settled();
    expect(row("salt")?.amount).toBe(3);
    expect(reads).not.toHaveBeenCalled();

    await replay();
    await settled();
    expect(rows()).toEqual(server.rows());
    expect(row("salt")?.amount).toBe(3);
  });

  it("a restock made live waits for the use-up Queued before it", async () => {
    const pantry = await open([MILK]);

    online = false;
    act(() => pantry.markPantryIngredientUsedUp("milk"));
    await settled();
    online = true;
    await act(async () => {
      await pantry.addPantryIngredient(PICKED_MILK, "milk", { amount: 2, unit: "liter" });
    });
    await settled();
    expect(server.rows()).toEqual([MILK]);

    await expect(replay()).resolves.toMatchObject({ removed: 2, parked: 0 });
    expect(server.rows()).toMatchObject([{ id: "milk", amount: 2, runOut: false }]);
  });

  it.each<[string, (m: ReturnType<typeof usePantryMutations>, id: string) => void, object[]]>([
    ["an edit", (m, id) => m.editPantryIngredient(id, { amount: 9 }), [{ amount: 9 }]],
    ["a use-up", (m, id) => m.markPantryIngredientUsedUp(id), [{ runOut: true }]],
    ["a removal", (m, id) => m.removePantryFood(id), []],
  ])("%s made live waits for the add Queued before it", async (_, write, left) => {
    const pantry = await open([]);

    online = false;
    await act(async () => {
      await pantry.addPantryIngredient(PICKED_MILK, "milk", { amount: 2 });
    });
    online = true;
    act(() => write(pantry, rows()[0]!.id));
    await settled();
    expect(await queued()).toHaveLength(2);

    await expect(replay()).resolves.toMatchObject({ removed: 2, parked: 0 });
    expect(server.rows()).toMatchObject(left);
    expect(server.rows()).toHaveLength(left.length);
  });
});
