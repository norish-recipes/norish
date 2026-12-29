/** A line added while the server takes requests and never answers: the real writes and Outbox link
 * over tRPC's own client, and a server that answers again later. */
import type { TRPCLink } from "@trpc/client";
import { act, renderHook } from "@testing-library/react";
import { createTRPCClient } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@norish/trpc/client";
import { createTestWrapper, fakePlatformAdapter } from "@norish/shared-react/platform/testing";

import type { OfflineEngine } from "../../offline/engine";
import type { GroceriesData, GroceriesMutationsResult } from "../types";
import { createOfflineEngine } from "../../offline/engine";
import { householdQueryKey } from "../../offline/household";
import { MUTATION_SEND_TIMEOUT_MS } from "../../offline/outbox-link";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { createOperationIdLink } from "../../trpc/operation-id-link";
import { useGroceriesMutations } from "../use-groceries-mutations";
import { createMockGroceriesData } from "./test-utils";

const trpc = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("../../trpc", () => ({ useTRPC: () => trpc.current }));

describe("a line added while the server is silent", () => {
  let engine: OfflineEngine;
  let client: ReturnType<typeof createTRPCClient<AppRouter>>;
  let isSilent: boolean;
  /** What reached the server: the procedure, and the id its answer is kept under. */
  let arrived: Array<[path: string, operationId: unknown]>;
  /** The server's list, by the ids of its lines. */
  let rows: Set<string>;
  let listKey: readonly unknown[];

  beforeEach(async () => {
    vi.useFakeTimers();
    isSilent = true;
    arrived = [];
    rows = new Set();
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
          arrived.push([op.path, (op.context.headers as Record<string, string>)["x-operation-id"]]);
          if (isSilent) return;
          if (op.path === "groceries.create") {
            for (const { id } of op.input as Array<{ id: string }>) rows.add(id);
          } else if (op.path === "groceries.delete") {
            for (const { id } of (op.input as { groceries: Array<{ id: string }> }).groceries) {
              rows.delete(id);
            }
          }
          observer.next({ result: { type: "data", data: { ids: [], stale: false } } });
          observer.complete();
        });

    client = createTRPCClient<AppRouter>({
      links: [createOperationIdLink(), engine.outboxLink, server],
    });
    const proxy = createTRPCOptionsProxy<AppRouter>({ client, queryClient: engine.queryClient });

    trpc.current = proxy;
    listKey = proxy.groceries.list.queryKey();
    engine.queryClient.setQueryData(listKey, createMockGroceriesData([]));
  });
  afterEach(() => vi.useRealTimers());

  const write = (make: (m: GroceriesMutationsResult) => unknown) => {
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(engine.queryClient, fakePlatformAdapter()),
    });

    act(() => void make(result.current));
  };
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const listed = () => engine.queryClient.getQueryData<GroceriesData>(listKey)!.groceries;
  const queued = async () => (await engine.outbox.forOwner("u1", "pending")).map((e) => e.path);
  const replay = async () => {
    isSilent = false;
    engine.setOffline(false);
    await engine
      .createRecovery({
        transport: client as never,
        verifySession: async () => "match",
        currentHousehold: async () => "h1",
        refetchActiveQueries: async () => {},
        topUp: async () => {},
      })
      .recover();
  };

  it("is stored as the connection says Offline, and lands once under the id it was sent with", async () => {
    write((m) => m.createGrocery("milk"));
    await wait(5_000);
    expect(await queued()).toEqual([]);
    engine.setOffline(true);
    await wait(0);
    expect(await queued()).toEqual(["groceries.create"]);

    await replay();
    const sent = arrived.map(([, operationId]) => operationId);

    expect(sent).toEqual([expect.any(String), sent[0]]);
    expect(await queued()).toEqual([]);
    expect(rows.size).toBe(1);
  });

  it("is stored within the time a send may take where nothing says Offline", async () => {
    write((m) => m.createGrocery("milk"));
    write((m) => m.createRecurringGrocery("bread", { rule: "week", interval: 1 }));
    await wait(MUTATION_SEND_TIMEOUT_MS * 2);
    expect(await queued()).toEqual(["groceries.create", "groceries.createRecurring"]);
  });

  it.each(["before", "after"] as const)(
    "stays off the list when it was deleted %s the connection said Offline",
    async (when) => {
      write((m) => m.createGrocery("milk"));
      await wait(0);
      const [milk] = listed();

      if (when === "after") engine.setOffline(true);
      write((m) => m.deleteGroceries([milk!.id]));
      await wait(5_000);
      engine.setOffline(true);
      await wait(0);
      expect(await queued()).toEqual(["groceries.create", "groceries.delete"]);

      await replay();
      expect(await queued()).toEqual([]);
      expect([...rows]).toEqual([]);
    }
  );
});
