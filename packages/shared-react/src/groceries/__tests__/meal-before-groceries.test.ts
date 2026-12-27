/** The lines for a Planned Meal reach the server after the meal, live and Queued: the real plan and
 * grocery writes and Outbox link, over tRPC's own client and a server that notes what reaches it. */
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
import { useCalendarMutations } from "../../calendar/use-calendar-mutations";
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { useGroceriesMutations } from "../use-groceries-mutations";
import { createMockGroceriesData } from "./test-utils";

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
  /** What reached the server, in order; its answer to the plan waits for `answer`. */
  let arrived: Array<{ path: string; input: unknown }>;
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
          arrived.push({ path: op.path, input: op.input });
          void (op.path === PLAN ? answer.promise : Promise.resolve()).then(() =>
            observer.next({ result: { type: "data", data: { ids: ["g"] } } })
          );
        });
    const proxy = createTRPCOptionsProxy<AppRouter>({
      client: createTRPCClient<AppRouter>({ links: [engine.outboxLink, server] }),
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
        { name: "rice", amount: 200, unit: "g", plannedMeal: { id, servings: 4 } },
      ]);
    });

    return id;
  }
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
    expect(arrived[1]!.input).toMatchObject([{ plannedMeal: { id, servings: 4 } }]);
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
});
