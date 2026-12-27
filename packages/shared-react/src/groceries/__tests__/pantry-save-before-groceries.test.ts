/** "Add to groceries" in a food's Save follows the Pantry's write, live and Queued: the real draft,
 * writes and Outbox link, over tRPC's own client and a server that notes what reaches it. */
import type { TRPCLink } from "@trpc/client";
import { act, renderHook } from "@testing-library/react";
import { createTRPCClient, TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@norish/trpc/client";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OfflineEngine } from "../../offline/engine";
import type { GroceriesData } from "../types";
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { MUTATION_SEND_TIMEOUT_MS } from "../../offline/outbox-link";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { PANTRY_WRITES_SCOPE } from "../../offline/write-scopes";
import { useGroceriesMutations } from "../use-groceries-mutations";
import { usePantryFoodDraft } from "../use-pantry-food-draft";
import {
  createMockGroceriesData,
  createMockGrocery,
  createMockPantryIngredient,
} from "./test-utils";

type Proxy = ReturnType<typeof createTRPCOptionsProxy<AppRouter>>;

const trpc = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({ units: {} }),
}));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../use-groceries-query", () => ({ useLinesOnTheList: () => [] }));
vi.mock("../../trpc", () => ({ useTRPC: () => trpc.current }));

const MILK = createMockPantryIngredient({ id: "milk", name: "milk", amount: 2 });
const SAVE = "pantry.saveFood";
const CREATE = "groceries.create";
const DELETE = "groceries.delete";
const BREAD = createMockGrocery({ id: "bread", name: "bread" });

describe("a Save that uses a food up and puts it on the list", () => {
  let engine: OfflineEngine;
  let proxy: Proxy;
  /** Whether the server is in reach, asked as each write is sent. */
  let online: (path: string) => boolean;
  /** What reached the server, in order; its answer to the Pantry's save waits for `answer`. */
  let arrived: string[];
  let answer: PromiseWithResolvers<void>;

  beforeEach(async () => {
    online = () => true;
    arrived = [];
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
          arrived.push(op.path);
          const data =
            op.path === SAVE ? { success: true, stale: false, removedIds: [] } : { ids: ["g"] };

          void (op.path === SAVE ? answer.promise : Promise.resolve()).then(() =>
            observer.next({ result: { type: "data", data } })
          );
        });

    proxy = createTRPCOptionsProxy<AppRouter>({
      client: createTRPCClient<AppRouter>({ links: [engine.outboxLink, server] }),
      queryClient: engine.queryClient,
    });
    trpc.current = proxy;
    engine.queryClient.setQueryData(proxy.pantry.entries.queryKey(), [MILK]);
    engine.queryClient.setQueryData<GroceriesData>(
      proxy.groceries.list.queryKey(),
      createMockGroceriesData([BREAD])
    );
  });

  const listed = () =>
    engine.queryClient
      .getQueryData<GroceriesData>(proxy.groceries.list.queryKey())!
      .groceries.filter(({ id }) => id !== BREAD.id)
      .map(({ name, amount }) => [name, amount]);
  /** Makes a write from the Groceries page. */
  const onTheList = (write: (m: ReturnType<typeof useGroceriesMutations>) => unknown) => {
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
    });

    act(() => void write(result.current));
  };
  /** Takes the milk just put on the list off it again. */
  const deleteMilk = () => {
    const milk = engine.queryClient
      .getQueryData<GroceriesData>(proxy.groceries.list.queryKey())!
      .groceries.find(({ name }) => name === "milk")!;

    onTheList((m) => m.deleteGroceries([milk.id]));
  };
  const queued = async () => (await engine.outbox.forOwner("u1", "pending")).map((e) => e.path);
  const settled = () =>
    act(() => vi.waitFor(() => expect(engine.queryClient.isMutating()).toBe(0)));

  function save() {
    const { result } = renderHook(() => usePantryFoodDraft(MILK, "en", [MILK]), {
      wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
    });

    act(() => result.current.setUsed(MILK, true));
    act(() => result.current.setInGroceries(true));
    act(() => result.current.save());
  }

  it("shows the grocery at once, and sends it once the Pantry's save is answered", async () => {
    save();
    await act(() => vi.waitFor(() => expect(arrived).toContain(SAVE)));
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(listed()).toEqual([["milk", 2]]);
    expect(arrived).toEqual([SAVE]);

    answer.resolve();
    await settled();
    expect(arrived).toEqual([SAVE, CREATE]);
  });

  it("queues it behind the Pantry's save offline", async () => {
    online = () => false;
    save();
    await settled();
    expect(await queued()).toEqual([SAVE, CREATE]);
    expect(listed()).toEqual([["milk", 2]]);
  });

  it("queues it behind a Pantry write still waiting, though the server is back", async () => {
    online = (path) => path !== SAVE;
    save();
    await settled();
    expect(arrived).toEqual([]);
    expect(await queued()).toEqual([SAVE, CREATE]);
  });

  it("sends the grocery's deletion after its creation, though the Pantry's save stalls", async () => {
    save();
    await act(() => vi.waitFor(() => expect(arrived).toContain(SAVE)));
    deleteMilk();
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(listed()).toEqual([]);
    expect(arrived).toEqual([SAVE]);

    answer.resolve();
    await settled();
    expect(arrived).toEqual([SAVE, CREATE, DELETE]);
  });

  it("queues the grocery's deletion behind its creation, though the server is back", async () => {
    online = () => false;
    save();
    await settled();
    online = () => true;
    deleteMilk();
    // A grocery no waiting write creates is sent at once.
    onTheList((m) => m.deleteGroceries([BREAD.id]));
    await settled();

    expect(await queued()).toEqual([SAVE, CREATE, DELETE]);
    expect(arrived).toEqual([DELETE]);
  });

  it("goes out past a Pantry write parked as a conflict", async () => {
    online = (path) => path !== SAVE;
    save();
    await settled();
    const [parked, created] = await engine.outbox.forOwner("u1");

    await engine.outbox.park(parked!.seq, "conflict");
    await engine.outbox.remove(created!.seq);
    act(() => engine.queryClient.setQueryData(proxy.pantry.entries.queryKey(), [MILK]));
    online = () => true;
    answer.resolve();
    save();
    await settled();
    expect(arrived).toEqual([SAVE, CREATE]);
  });

  describe("behind a Pantry write with no answer", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    it("is Queued with it once it times out, and lets the grocery writes after it go", async () => {
      save();
      onTheList((m) => m.toggleGroceries([BREAD.id], true));
      await pass(MUTATION_SEND_TIMEOUT_MS);
      expect(await queued()).toEqual([SAVE, CREATE]);
      expect(arrived).toEqual([SAVE, "groceries.toggle"]);
    });

    it("waits no longer than that write may take, where it never settles", async () => {
      const stuck = { scope: PANTRY_WRITES_SCOPE, mutationFn: () => new Promise(() => {}) };

      void engine.queryClient
        .getMutationCache()
        .build(engine.queryClient, stuck)
        .execute(undefined);
      onTheList((m) => m.createGroceriesFromData([{ name: "milk" }], { afterPantry: true }));
      onTheList((m) => m.toggleGroceries([BREAD.id], true));
      await pass(MUTATION_SEND_TIMEOUT_MS);
      expect(arrived).toEqual([]);
      await pass(MUTATION_SEND_TIMEOUT_MS);
      expect(arrived).toEqual([CREATE, "groceries.toggle"]);
    });
  });
});
