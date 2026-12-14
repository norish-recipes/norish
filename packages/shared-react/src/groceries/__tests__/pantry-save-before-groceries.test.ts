/** "Add to groceries" in a food's Save follows the Pantry's write, live and Queued: the real draft,
 * writes and Outbox link, over tRPC's own client and a server that notes what reaches it. */
import type { TRPCLink } from "@trpc/client";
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
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { usePantryFoodDraft } from "../use-pantry-food-draft";
import { createMockGroceriesData, createMockPantryIngredient } from "./test-utils";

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
    engine.queryClient.setQueryData(proxy.pantry.list.queryKey(), [MILK]);
    engine.queryClient.setQueryData<GroceriesData>(
      proxy.groceries.list.queryKey(),
      createMockGroceriesData()
    );
  });

  const listed = () =>
    engine.queryClient
      .getQueryData<GroceriesData>(proxy.groceries.list.queryKey())!
      .groceries.map(({ name, amount }) => [name, amount]);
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
});
