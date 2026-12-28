import { dehydrate, hydrate } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { PlatformAdapter } from "@norish/shared-react/platform";
import defaultUnits from "@norish/config/units.default.json";
import { useGroceriesMutations } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  sendRateLimited,
} from "@norish/shared-react/platform/testing";
import { parseEditedGroceryLine } from "@norish/shared/lib/ingredient-line";
import { isQueuedOutboxSignal, markOutboxAdmissionFailed } from "@norish/shared/lib/trpc-errors";

import { markGone, removeGone } from "../use-groceries-mutations";
import {
  createMockGroceriesData,
  createMockGrocery,
  createMockRecurringGrocery,
} from "./test-utils";

// What each procedure is sent; a test answers or refuses it by its implementation.
const _mockMutations = {
  create: vi.fn(),
  toggle: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  createRecurring: vi.fn(),
  updateRecurring: vi.fn(),
  deleteRecurring: vi.fn(),
  detachRecurring: vi.fn(),
  checkRecurring: vi.fn(),
  assignToStore: vi.fn(),
  reorderInStore: vi.fn(),
  markAllDone: vi.fn(),
  clear: vi.fn(),
  undoAdd: vi.fn(),
  undoClear: vi.fn(),
};

/** A procedure's mutation options as tRPC builds them: the caller's own, and its send. */
const procedure = (mutationFn: (input: unknown) => unknown) => ({
  mutationOptions: (options?: object) => ({ ...options, mutationFn }),
});

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    groceries: {
      list: {
        queryKey: () => ["groceries", "list"],
        queryOptions: () => ({
          queryKey: ["groceries", "list"],
          queryFn: async () => createMockGroceriesData(),
        }),
      },
      create: procedure(_mockMutations.create),
      toggle: procedure(_mockMutations.toggle),
      update: procedure(_mockMutations.update),
      delete: procedure(_mockMutations.delete),
      createRecurring: procedure(_mockMutations.createRecurring),
      updateRecurring: procedure(_mockMutations.updateRecurring),
      deleteRecurring: procedure(_mockMutations.deleteRecurring),
      detachRecurring: procedure(_mockMutations.detachRecurring),
      checkRecurring: procedure(_mockMutations.checkRecurring),
      markAllDone: procedure(_mockMutations.markAllDone),
      clear: procedure(_mockMutations.clear),
      undoAdd: procedure(_mockMutations.undoAdd),
      undoClear: procedure(_mockMutations.undoClear),
      assignToStore: procedure(_mockMutations.assignToStore),
      reorderInStore: procedure(_mockMutations.reorderInStore),
    },
    config: {
      units: {
        queryKey: () => ["config", "units"],
        queryOptions: () => ({
          queryKey: ["config", "units"],
          queryFn: async () => ({
            volumeUnits: [
              { name: "ml", aliases: ["milliliter"], type: "volume", metricEquivalent: 1 },
              { name: "l", aliases: ["liter"], type: "volume", metricEquivalent: 1000 },
              { name: "cup", aliases: ["cups"], type: "volume", metricEquivalent: 236.588 },
            ],
            weightUnits: [
              { name: "g", aliases: ["gram"], type: "weight", metricEquivalent: 1 },
              { name: "kg", aliases: ["kilogram"], type: "weight", metricEquivalent: 1000 },
            ],
            defaultUnit: "piece",
          }),
        }),
      },
    },
  }),
}));

vi.mock("../../config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units, isLoading: false, error: null }) };
});

vi.mock("@norish/shared/lib/recurrence/calculator", () => ({
  calculateNextOccurrence: vi.fn(() => "2025-01-22"),
  getTodayString: vi.fn(() => "2025-01-15"),
}));

describe("useGroceriesMutations", () => {
  let queryClient: ReturnType<typeof createTestQueryClient>;
  let adapter: PlatformAdapter;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    adapter = fakePlatformAdapter();
    for (const send of Object.values(_mockMutations)) send.mockReset();
    // The server keeps what it was sent, under the ids it was sent with.
    _mockMutations.create.mockImplementation(async (rows: Array<{ id: string }>) => ({
      ids: rows.map((row) => row.id),
    }));
  });

  /** Answers the next send of a procedure when the test says, the way a slow server does. */
  const answerLater = (send: (typeof _mockMutations)[keyof typeof _mockMutations]) => {
    const answer = Promise.withResolvers<unknown>();

    send.mockImplementationOnce(() => answer.promise);

    return answer;
  };
  /** Every send answered and every answer handled. */
  const settled = () =>
    act(async () => {
      await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    });
  const list = () =>
    queryClient.getQueryData<ReturnType<typeof createMockGroceriesData>>(["groceries", "list"]);

  describe("reorders", () => {
    it("sends a second quick drop only once the first is answered", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData(
          [
            createMockGrocery({ id: "a", sortOrder: 0, version: 1 }),
            createMockGrocery({ id: "b", sortOrder: 1, version: 1 }),
          ],
          []
        )
      );
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const first = answerLater(_mockMutations.reorderInStore);

      _mockMutations.reorderInStore.mockResolvedValue({ success: true, stale: false });
      act(() =>
        result.current.reorderGroceriesInStore([
          { id: "b", sortOrder: 0 },
          { id: "a", sortOrder: 1 },
        ])
      );
      act(() =>
        result.current.reorderGroceriesInStore([
          { id: "a", sortOrder: 0 },
          { id: "b", sortOrder: 1 },
        ])
      );
      await act(async () => {
        await vi.waitFor(() => expect(_mockMutations.reorderInStore).toHaveBeenCalledOnce());
      });

      first.resolve({ success: true, stale: false });
      await settled();

      // The second was sent at the version the first stored.
      expect(_mockMutations.reorderInStore).toHaveBeenCalledTimes(2);
      expect(_mockMutations.reorderInStore.mock.calls[1]?.[0]).toMatchObject({
        updates: [
          { id: "a", sortOrder: 0, version: 2 },
          { id: "b", sortOrder: 1, version: 2 },
        ],
      });
      expect(list()?.groceries.map((grocery) => grocery.id)).toEqual(["a", "b"]);
    });
  });

  describe("write order", () => {
    /** A server holding each line's version: a write at another version is refused as stale. */
    const versionedServer = (versions: Record<string, number>) => {
      const stored: string[] = [];
      const write =
        (name: string, rowsOf: (input: never) => Array<{ id: string; version: number }>) =>
        async (input: never) => {
          const rows = rowsOf(input);

          if (rows.some((row) => versions[row.id] !== row.version)) return { stale: true };
          for (const row of rows) versions[row.id] = row.version + 1;
          stored.push(name);

          return { success: true, stale: false };
        };

      _mockMutations.reorderInStore.mockImplementation(
        write(
          "reorder",
          (input: { updates: Array<{ id: string; version: number }> }) => input.updates
        )
      );
      _mockMutations.toggle.mockImplementation(
        write(
          "toggle",
          (input: { groceries: Array<{ id: string; version: number }> }) => input.groceries
        )
      );
      _mockMutations.update.mockImplementation(
        write("update", (input: { groceryId: string; version: number }) => [
          { id: input.groceryId, version: input.version },
        ])
      );

      return stored;
    };
    const seed = () =>
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData(
          [
            createMockGrocery({ id: "a", sortOrder: 0, version: 1 }),
            createMockGrocery({ id: "b", sortOrder: 1, version: 1 }),
          ],
          []
        )
      );
    /** Holds the next send of a procedure until the test lets it through to the server. */
    const holdNext = (send: (typeof _mockMutations)[keyof typeof _mockMutations]) => {
      const gate = Promise.withResolvers<void>();
      const pass = send.getMockImplementation();

      send.mockImplementationOnce(async (input: unknown) => {
        await gate.promise;

        return pass?.(input);
      });

      return gate;
    };

    it("lands drop, drop, then a tick of a line the second drop renumbered", async () => {
      seed();
      const stored = versionedServer({ a: 1, b: 1 });
      const first = holdNext(_mockMutations.reorderInStore);
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() =>
        result.current.reorderGroceriesInStore([
          { id: "b", sortOrder: 0 },
          { id: "a", sortOrder: 1 },
        ])
      );
      act(() =>
        result.current.reorderGroceriesInStore([
          { id: "a", sortOrder: 0 },
          { id: "b", sortOrder: 1 },
        ])
      );
      act(() => result.current.toggleGroceries(["a"], true));
      first.resolve();
      await settled();

      expect(stored).toEqual(["reorder", "reorder", "toggle"]);
    });

    it("lands a tick and an edit of the same line made at once", async () => {
      seed();
      const stored = versionedServer({ a: 1, b: 1 });
      const first = holdNext(_mockMutations.toggle);
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() => result.current.toggleGroceries(["a"], true));
      act(() => result.current.updateGrocery("a", "2 apples"));
      first.resolve();
      await settled();

      expect(stored).toEqual(["toggle", "update"]);
    });

    it("still sends the writes behind one that failed", async () => {
      seed();
      const stored = versionedServer({ a: 1, b: 1 });
      const first = answerLater(_mockMutations.reorderInStore);
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() =>
        result.current.reorderGroceriesInStore([
          { id: "b", sortOrder: 0 },
          { id: "a", sortOrder: 1 },
        ])
      );
      act(() => result.current.toggleGroceries(["b"], true));
      await act(async () => {
        await vi.waitFor(() => expect(_mockMutations.reorderInStore).toHaveBeenCalledOnce());
      });
      expect(_mockMutations.toggle).not.toHaveBeenCalled();

      await act(async () => first.reject(new Error("database down")));
      await settled();

      // Sent at the version the failed reorder would have left, so the server refuses it.
      expect(_mockMutations.toggle).toHaveBeenCalledOnce();
      expect(_mockMutations.toggle.mock.calls[0]?.[0]).toMatchObject({
        groceries: [{ id: "b", version: 2 }],
      });
      await expect(_mockMutations.toggle.mock.results[0]?.value).resolves.toEqual({ stale: true });
      expect(stored).toEqual([]);
    });
  });

  describe("module structure", () => {
    it("exports all expected mutation functions", async () => {
      // Set up initial data in cache
      const initialData = createMockGroceriesData(
        [createMockGrocery({ id: "g1", name: "Milk" })],
        [createMockRecurringGrocery({ id: "r1", name: "Weekly Eggs" })]
      );

      queryClient.setQueryData(["groceries", "list"], initialData);

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      // Verify all expected functions are exported
      expect(result.current).toHaveProperty("createGrocery");
      expect(result.current).toHaveProperty("createRecurringGrocery");
      expect(result.current).toHaveProperty("toggleGroceries");
      expect(result.current).toHaveProperty("toggleRecurringGrocery");
      expect(result.current).toHaveProperty("updateGrocery");
      expect(result.current).toHaveProperty("updateRecurringGrocery");
      expect(result.current).toHaveProperty("deleteGroceries");
      expect(result.current).toHaveProperty("deleteRecurringGrocery");

      // Verify they are functions
      expect(typeof result.current.createGrocery).toBe("function");
      expect(typeof result.current.createRecurringGrocery).toBe("function");
      expect(typeof result.current.toggleGroceries).toBe("function");
      expect(typeof result.current.toggleRecurringGrocery).toBe("function");
      expect(typeof result.current.updateGrocery).toBe("function");
      expect(typeof result.current.updateRecurringGrocery).toBe("function");
      expect(typeof result.current.deleteGroceries).toBe("function");
      expect(typeof result.current.deleteRecurringGrocery).toBe("function");
    });

    it("adds created groceries to the cache optimistically", async () => {
      const initialData = createMockGroceriesData(
        [createMockGrocery({ id: "existing", name: "Milk", storeId: "store-1", sortOrder: 0 })],
        []
      );

      queryClient.setQueryData(["groceries", "list"], initialData);

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() => {
        result.current.createGrocery("1 piece Apples", "store-1");
      });

      const data = queryClient.getQueryData<ReturnType<typeof createMockGroceriesData>>([
        "groceries",
        "list",
      ]);

      expect(data?.groceries[0]).toMatchObject({
        name: "Apples",
        amount: 1,
        unit: "piece",
        isDone: false,
        storeId: "store-1",
        sortOrder: 0,
      });
      expect(data?.groceries[1]).toMatchObject({
        id: "existing",
        sortOrder: 1,
      });
    });

    it("stores a typed unit as its id, and the server's answer replaces the row in place", async () => {
      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData([], []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.create.mockImplementationOnce(
        async ([sent]: Array<{ id: string; unit: string }>) => {
          const oil = createMockGrocery({ id: sent!.id, name: "Öl", amount: 2, unit: sent!.unit });

          return { ids: [oil.id], createdGroceries: [oil], returnedGroceries: [oil] };
        }
      );
      act(() => result.current.createGrocery("2 EL Öl"));

      expect(list()?.groceries).toEqual([
        expect.objectContaining({ name: "Öl", amount: 2, unit: "tablespoon" }),
      ]);
      await settled();

      expect(_mockMutations.create.mock.calls[0]![0]).toEqual([
        expect.objectContaining({ name: "Öl", amount: 2, unit: "tablespoon" }),
      ]);
      expect(list()?.groceries).toEqual([
        expect.objectContaining({ name: "Öl", amount: 2, unit: "tablespoon" }),
      ]);
    });

    it("adds several lines in one create, each with an id and a Store of its own", async () => {
      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData([], []));
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      const add = () =>
        result.current.addGroceries([
          { name: "milk", amount: 1, unit: "liter", storeId: "store-1" },
          { name: "eggs", amount: null, unit: null, storeId: null },
        ]);

      expect(await act(add)).toBe(true);
      expect(_mockMutations.create).toHaveBeenCalledOnce();
      const [milk, eggs] = _mockMutations.create.mock.calls[0]![0];

      expect(milk).toMatchObject({ name: "milk", amount: 1, storeId: "store-1", isDone: false });
      expect(eggs).toMatchObject({ name: "eggs", amount: null, unit: null, storeId: null });
      expect(milk.id).not.toBe(eggs.id);
      _mockMutations.create.mockRejectedValueOnce(new Error("Store not found"));
      expect(await act(add)).toBe(false);
    });

    it.each([
      ["Eggs:", "Eggs:"],
      ["For the kids", "For the kids"],
      ["# Eggs", "# Eggs"],
    ])("adds the typed %j under the name %j, never a heading", async (raw, name) => {
      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData([], []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.create.mockImplementationOnce(() => new Promise(() => {}));
      act(() => result.current.createGrocery(raw));

      expect(list()?.groceries).toEqual([expect.objectContaining({ name })]);
      await vi.waitFor(() => expect(_mockMutations.create).toHaveBeenCalled());
      expect(_mockMutations.create.mock.calls[0]![0]).toEqual([expect.objectContaining({ name })]);
    });

    it("keeps a typed edit that reads like a heading as written", () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "eggs", name: "eggs" })], [])
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.update.mockImplementationOnce(() => new Promise(() => {}));
      act(() => result.current.updateGrocery("eggs", "Eggs:"));

      expect(list()?.groceries).toEqual([expect.objectContaining({ id: "eggs", name: "Eggs:" })]);
    });

    it("sends and caches a unit added as typed as its id", async () => {
      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData([], []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.create.mockImplementationOnce(() => new Promise(() => {}));
      act(() => {
        void result.current.createGroceriesFromData([{ name: "Öl", amount: 2, unit: "EL" }]);
      });
      await vi.waitFor(() => expect(_mockMutations.create).toHaveBeenCalled());

      expect(_mockMutations.create.mock.calls[0]![0]).toEqual([
        expect.objectContaining({ unit: "tablespoon" }),
      ]);
      expect(list()?.groceries).toEqual([expect.objectContaining({ unit: "tablespoon" })]);
    });

    it("shows an edited unit as its id before the server answers", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "oil", name: "Öl", unit: "EL" })], [])
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.update.mockImplementationOnce(() => new Promise(() => {}));
      act(() => result.current.updateGrocery("oil", "3 EL Öl"));

      expect(list()?.groceries).toEqual([
        expect.objectContaining({ id: "oil", amount: 3, unit: "tablespoon" }),
      ]);
    });

    describe("a row whose unit the units map doesn't know", () => {
      const eggs = createMockGrocery({
        id: "eggs",
        name: "eggs",
        unit: "Trays",
        amount: 2,
        recurringGroceryId: "r-eggs",
      });
      // What the server stores for the text, read against the row as stored.
      const stored = (raw: string) => {
        const { name, amount, unit } = parseEditedGroceryLine(raw, eggs, defaultUnits as UnitsMap)!;

        return { name, amount, unit };
      };
      const mount = () => {
        queryClient.setQueryData(
          ["groceries", "list"],
          createMockGroceriesData([eggs], [createMockRecurringGrocery({ id: "r-eggs" })])
        );

        return renderHook(() => useGroceriesMutations(), {
          wrapper: createTestWrapper(queryClient, adapter),
        }).result;
      };

      it("keeps it through an edit, as the server stores it", () => {
        const result = mount();

        _mockMutations.update.mockImplementationOnce(() => new Promise(() => {}));
        act(() => result.current.updateGrocery("eggs", "3 Trays eggs"));

        expect(stored("3 Trays eggs")).toEqual({ name: "eggs", amount: 3, unit: "Trays" });
        expect(list()?.groceries).toEqual([
          expect.objectContaining({ id: "eggs", ...stored("3 Trays eggs") }),
        ]);
      });

      it("keeps it through a detach, as the server stores it", () => {
        const result = mount();

        _mockMutations.detachRecurring.mockImplementationOnce(() => new Promise(() => {}));
        act(() => result.current.updateRecurringGrocery("r-eggs", "eggs", "2 Trays eggs", null));

        expect(list()?.groceries).toEqual([
          expect.objectContaining({ id: "eggs", name: "eggs", amount: 2, unit: "Trays" }),
        ]);
        expect(list()?.groceries[0]).toMatchObject(stored("2 Trays eggs"));
      });

      it("keeps it through a change of the repeat", async () => {
        const result = mount();

        _mockMutations.updateRecurring.mockImplementationOnce(() => new Promise(() => {}));
        act(() =>
          result.current.updateRecurringGrocery("r-eggs", "eggs", "2 Trays eggs", {
            rule: "week",
            interval: 2,
          })
        );
        await vi.waitFor(() => expect(_mockMutations.updateRecurring).toHaveBeenCalled());

        expect(_mockMutations.updateRecurring.mock.calls[0]![0]).toMatchObject({
          data: { name: "eggs", amount: 2, unit: "Trays" },
        });
        expect(list()?.groceries[0]).toMatchObject(stored("2 Trays eggs"));
      });

      it("keeps it through turning the line into a repeating one", async () => {
        const result = mount();

        _mockMutations.createRecurring.mockImplementationOnce(() => new Promise(() => {}));
        act(() =>
          result.current.createRecurringGrocery(
            "3Trays eggs",
            { rule: "week", interval: 1 },
            null,
            undefined,
            "eggs"
          )
        );
        await vi.waitFor(() => expect(_mockMutations.createRecurring).toHaveBeenCalled());

        expect(stored("3Trays eggs")).toEqual({ name: "eggs", amount: 3, unit: "Trays" });
        expect(_mockMutations.createRecurring.mock.calls[0]![0]).toMatchObject(
          stored("3Trays eggs")
        );
      });
    });

    it("keeps the sort order and version the answer gives a row the new one moved down", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData(
          [createMockGrocery({ id: "milk", storeId: "store-1", sortOrder: 0, version: 1 })],
          []
        )
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.create.mockImplementationOnce(async ([sent]: Array<{ id: string }>) => {
        const apples = createMockGrocery({ id: sent!.id, storeId: "store-1", sortOrder: 0 });
        const milk = createMockGrocery({
          id: "milk",
          storeId: "store-1",
          sortOrder: 1,
          version: 2,
        });

        return {
          ids: [apples.id],
          createdGroceries: [apples],
          updatedGroceries: [milk],
          returnedGroceries: [apples],
        };
      });
      act(() => result.current.createGrocery("1 piece Apples", "store-1"));
      await settled();

      expect(list()?.groceries.find((grocery) => grocery.id === "milk")).toMatchObject({
        sortOrder: 1,
        version: 2,
      });
    });

    it("puts every grocery a typed name became on the list, in place of the one typed", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "existing", name: "Milk" })], [])
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.create.mockImplementationOnce(async ([sent]: Array<{ id: string }>) => {
        const zout = createMockGrocery({ id: sent!.id, name: "zout" });
        const peper = createMockGrocery({ id: "peper", name: "peper" });

        return {
          ids: [zout.id, peper.id],
          createdGroceries: [zout, peper],
          updatedGroceries: [],
          returnedGroceries: [zout, peper],
        };
      });
      act(() => result.current.createGrocery("zout en peper"));
      await settled();

      const data = list();

      expect(data?.groceries.map((grocery) => grocery.name).sort()).toEqual([
        "Milk",
        "peper",
        "zout",
      ]);
    });

    it("puts what a meal needed beside the lines sent on the list, and drops one it didn't", async () => {
      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData([], []));
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const extra = createMockGrocery({ id: "extra", name: "mince" });

      _mockMutations.create.mockResolvedValueOnce({
        ids: [],
        createdGroceries: [extra],
        updatedGroceries: [],
        returnedGroceries: [],
      });
      act(() => result.current.createGrocery("rice"));
      await settled();

      expect(list()?.groceries.map((grocery) => grocery.name)).toEqual(["mince"]);
    });

    it("removes an optimistic grocery and reports a failed Outbox admission", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "existing", name: "Milk" })], [])
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const admissionError = new TypeError("Failed to fetch");

      markOutboxAdmissionFailed(admissionError);
      expect(isQueuedOutboxSignal(admissionError)).toBe(false);
      _mockMutations.create.mockRejectedValueOnce(admissionError);
      act(() => result.current.createGrocery("Apples"));
      await settled();

      expect(adapter.showError).toHaveBeenCalledWith(
        "The grocery change was not saved. Please try again.",
        "groceries-mutations"
      );
      expect(list()?.groceries.map((grocery) => grocery.id)).toEqual(["existing"]);
    });

    it("rolls back a grocery check-off and reports a failed Outbox admission", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "g1", isDone: false, version: 3 })], [])
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const admissionError = new TypeError("Failed to fetch");

      markOutboxAdmissionFailed(admissionError);
      _mockMutations.toggle.mockRejectedValueOnce(admissionError);
      act(() => result.current.toggleGroceries(["g1"], true));
      await settled();

      expect(adapter.showError).toHaveBeenCalledWith(
        "The grocery change was not saved. Please try again.",
        "groceries-mutations"
      );
      expect(list()?.groceries[0]).toMatchObject({ id: "g1", isDone: false, version: 3 });
    });

    it("rolls back a rate-limited tick and says only that the demo's limit is reached", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "g1", isDone: false, version: 3 })], [])
      );
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations.toggle.mockImplementationOnce(() => sendRateLimited("groceries.toggle"));
      act(() => result.current.toggleGroceries(["g1"], true));
      await settled();

      expect(adapter.toast.show).toHaveBeenCalledExactlyOnceWith({
        severity: "danger",
        title: "common.errors.demoRateLimited",
      });
      expect(adapter.showError).not.toHaveBeenCalled();
      expect(list()?.groceries[0]).toMatchObject({ id: "g1", isDone: false, version: 3 });
    });

    it.each([
      ["toggle", (m: ReturnType<typeof useGroceriesMutations>) => m.toggleGroceries(["g1"], true)],
      ["delete", (m: ReturnType<typeof useGroceriesMutations>) => m.deleteGroceries(["g1"])],
      ["clear", (m: ReturnType<typeof useGroceriesMutations>) => m.clearGroceries(["g1"])],
    ] as const)("a %s the server refused toasts once", async (path, write) => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "g1", version: 3 })], [])
      );
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      _mockMutations[path].mockRejectedValueOnce(new Error("database down"));
      act(() => write(result.current));
      await settled();

      // The server sends no `failed` event for the app's own writes, so this is the only toast.
      expect(adapter.showError).toHaveBeenCalledTimes(1);
      expect(list()?.groceries[0]).toMatchObject({ id: "g1", version: 3 });
    });

    it("does not put back a row a housemate removed while the failed write was on its way", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData(
          [
            createMockGrocery({ id: "g1", isDone: false, version: 3 }),
            createMockGrocery({ id: "g2", isDone: true, version: 5 }),
          ],
          []
        )
      );
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const toggle = answerLater(_mockMutations.toggle);

      act(() => result.current.toggleGroceries(["g1"], true));
      // The housemate's clear arrives as a `deleted` event.
      act(() => removeGone(queryClient, ["groceries", "list"], { groceryIds: ["g2"] }));
      await act(async () => toggle.reject(new Error("database down")));
      await settled();

      expect(list()?.groceries.map((grocery) => [grocery.id, grocery.isDone])).toEqual([
        ["g1", false],
      ]);
    });

    it("does not put back a recurring definition deleted while the failed write was on its way", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData(
          [createMockGrocery({ id: "g1", recurringGroceryId: "bread", version: 3 })],
          [createMockRecurringGrocery({ id: "bread" })]
        )
      );
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const toggle = answerLater(_mockMutations.toggle);

      act(() => result.current.toggleGroceries(["g1"], true));
      act(() => removeGone(queryClient, ["groceries", "list"], { recurringIds: ["bread"] }));
      await act(async () => toggle.reject(new Error("database down")));
      await settled();

      expect(list()?.recurringGroceries).toEqual([]);
      expect(list()?.groceries[0]).toMatchObject({ id: "g1", recurringGroceryId: null });
    });

    it("rolls back two saves that overlap and both fail, in the order they were sent", async () => {
      const before = createMockGroceriesData(
        [
          createMockGrocery({ id: "g1", name: "Milk", version: 3 }),
          createMockGrocery({ id: "g2", name: "Bread", version: 5 }),
        ],
        []
      );

      queryClient.setQueryData(["groceries", "list"], before);
      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      const first = answerLater(_mockMutations.update);
      const second = answerLater(_mockMutations.update);

      act(() => result.current.updateGrocery("g1", "Oat milk"));
      act(() => result.current.updateGrocery("g2", "Rye bread"));
      expect(list()?.groceries.map((grocery) => grocery.name)).toEqual(["Oat milk", "Rye bread"]);

      await act(async () => first.reject(new Error("Version conflict")));
      await act(async () => second.reject(new Error("Version conflict")));
      await settled();

      expect(list()?.groceries).toEqual(before.groceries);
      expect(adapter.showError).toHaveBeenCalledTimes(2);
    });
  });

  describe("a create answered after a housemate removed its row", () => {
    const render = () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "milk", name: "Milk" })], [])
      );

      return renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      }).result;
    };
    const sentId = (send: (typeof _mockMutations)[keyof typeof _mockMutations]) =>
      (send.mock.calls[0]?.[0] as Array<{ id: string }>)[0]!.id;

    it.each(["createGrocery", "createGroceriesFromData"] as const)(
      "does not put the row back through %s",
      async (action) => {
        const result = render();
        const answer = answerLater(_mockMutations.create);

        act(() => {
          if (action === "createGrocery") result.current.createGrocery("Apples");
          else void result.current.createGroceriesFromData([{ name: "Apples" }]);
        });
        await act(async () => {
          await vi.waitFor(() => expect(_mockMutations.create).toHaveBeenCalledOnce());
        });
        const id = sentId(_mockMutations.create);
        const apples = createMockGrocery({ id, name: "Apples" });

        act(() => removeGone(queryClient, ["groceries", "list"], { groceryIds: [id] }));
        await act(async () =>
          answer.resolve({ ids: [id], createdGroceries: [apples], returnedGroceries: [apples] })
        );
        await settled();

        expect(list()?.groceries.map((grocery) => grocery.id)).toEqual(["milk"]);
      }
    );

    it("does not put the line back through a recurring create", async () => {
      const result = render();
      const answer = answerLater(_mockMutations.createRecurring);
      const line = createMockGrocery({ id: "bread-line", name: "Bread" });
      const recurring = createMockRecurringGrocery({ id: "bread" });

      act(() => result.current.createRecurringGrocery("Bread", { rule: "week", interval: 1 }));
      act(() => removeGone(queryClient, ["groceries", "list"], { groceryIds: [line.id] }));
      await act(async () => answer.resolve({ recurringGrocery: recurring, grocery: line }));
      await settled();

      expect(list()?.groceries.map((grocery) => grocery.id)).toEqual(["milk"]);
    });
  });

  describe("a create answered after a housemate changed its row", () => {
    const listKey = ["groceries", "list"];
    const render = () => {
      queryClient.setQueryData(listKey, createMockGroceriesData([], []));

      return renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      }).result;
    };
    /** The housemate's rename, already on the list at a version the answer is behind. */
    const renamed = (row: ReturnType<typeof createMockGrocery>) =>
      queryClient.setQueryData<ReturnType<typeof createMockGroceriesData>>(
        listKey,
        (prev) => prev && { ...prev, groceries: [{ ...row, name: "Rye", version: 2 }] }
      );

    it.each(["createGrocery", "createGroceriesFromData"] as const)(
      "keeps the newer row through %s",
      async (action) => {
        const result = render();
        const answer = answerLater(_mockMutations.create);

        act(() => {
          if (action === "createGrocery") result.current.createGrocery("Bread");
          else void result.current.createGroceriesFromData([{ name: "Bread" }]);
        });
        await act(async () => {
          await vi.waitFor(() => expect(_mockMutations.create).toHaveBeenCalledOnce());
        });
        const id = (_mockMutations.create.mock.calls[0]?.[0] as Array<{ id: string }>)[0]!.id;
        const bread = createMockGrocery({ id, name: "Bread", version: 1 });

        act(() => renamed(bread));
        await act(async () =>
          answer.resolve({ ids: [id], createdGroceries: [bread], returnedGroceries: [bread] })
        );
        await settled();

        expect(list()?.groceries).toEqual([
          expect.objectContaining({ id, name: "Rye", version: 2 }),
        ]);
      }
    );

    it("keeps the newer line and definition through a recurring create", async () => {
      const result = render();
      const answer = answerLater(_mockMutations.createRecurring);
      const line = createMockGrocery({ id: "bread-line", name: "Bread", version: 1 });
      const recurring = createMockRecurringGrocery({ id: "bread", version: 1 });

      act(() => result.current.createRecurringGrocery("Bread", { rule: "week", interval: 1 }));
      act(() => {
        renamed(line);
        queryClient.setQueryData<ReturnType<typeof createMockGroceriesData>>(
          listKey,
          (prev) =>
            prev && { ...prev, recurringGroceries: [{ ...recurring, name: "Rye", version: 2 }] }
        );
      });
      await act(async () => answer.resolve({ recurringGrocery: recurring, grocery: line }));
      await settled();

      expect(list()?.groceries).toEqual([expect.objectContaining({ name: "Rye", version: 2 })]);
      expect(list()?.recurringGroceries).toEqual([
        expect.objectContaining({ name: "Rye", version: 2 }),
      ]);
    });
  });

  it("does not put a recurring definition back after its recurringDeleted event", async () => {
    queryClient.setQueryData(
      ["groceries", "list"],
      createMockGroceriesData([createMockGrocery({ id: "milk", name: "Milk" })], [])
    );
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(queryClient, adapter),
    });
    const answer = answerLater(_mockMutations.createRecurring);
    const line = createMockGrocery({ id: "bread-line", name: "Bread" });
    const recurring = createMockRecurringGrocery({ id: "bread" });

    act(() => result.current.createRecurringGrocery("Bread", { rule: "week", interval: 1 }));
    act(() => markGone([recurring.id]));
    await act(async () => answer.resolve({ recurringGrocery: recurring, grocery: line }));
    await settled();

    expect(list()?.recurringGroceries).toEqual([]);
  });

  describe("a list read already under way", () => {
    it("does not land over a grocery checked off while it ran", async () => {
      const before = createMockGroceriesData(
        [createMockGrocery({ id: "g1", isDone: false, version: 3 })],
        []
      );
      let answerRead: (data: typeof before) => void = () => {};

      // Fresh, so mounting reads nothing of its own.
      queryClient.setQueryDefaults(["groceries", "list"], { staleTime: Infinity });
      queryClient.setQueryData(["groceries", "list"], before);

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });
      // The page's own read, answered with the list as it was before the tick.
      const read = queryClient
        .query({
          queryKey: ["groceries", "list"],
          queryFn: () => new Promise<typeof before>((resolve) => (answerRead = resolve)),
          staleTime: 0,
        })
        .catch(() => undefined);

      act(() => result.current.toggleGroceries(["g1"], true));
      answerRead(before);
      await read;

      const data = queryClient.getQueryData<typeof before>(["groceries", "list"]);

      expect(data?.groceries[0]).toMatchObject({ id: "g1", isDone: true, version: 4 });
    });

    it("keeps a list restored while it waited, as an offline load restores it", () => {
      const restored = createMockGroceriesData(
        [createMockGrocery({ id: "g1", isDone: false, version: 3 })],
        []
      );

      queryClient.setQueryDefaults(["groceries", "list"], { staleTime: Infinity });
      // The read starts before the stored list is restored, and waits.
      void queryClient
        .query({
          queryKey: ["groceries", "list"],
          queryFn: () => new Promise<typeof restored>(() => {}),
          staleTime: 0,
        })
        .catch(() => undefined);
      // The stored copy, restored the way the persister restores it.
      const stored = createTestQueryClient();

      stored.setQueryData(["groceries", "list"], restored);
      hydrate(queryClient, dehydrate(stored));
      expect(queryClient.getQueryData(["groceries", "list"])).toEqual(restored);

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() => result.current.toggleGroceries(["g1"], true));

      const data = queryClient.getQueryData<typeof restored>(["groceries", "list"]);

      expect(data?.groceries[0]).toMatchObject({ id: "g1", isDone: true, version: 4 });
    });
  });

  describe("a component that only acts", () => {
    it("does not re-render when the list changes, and acts on the list as it is then", async () => {
      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([createMockGrocery({ id: "g1", version: 2 })], [])
      );
      let renders = 0;
      const { result } = renderHook(
        () => {
          renders += 1;

          return useGroceriesMutations();
        },
        { wrapper: createTestWrapper(queryClient, adapter) }
      );
      const before = renders;

      // A housemate's change lands; the cache tells its observers on the next tick.
      await act(async () => {
        queryClient.setQueryData(
          ["groceries", "list"],
          createMockGroceriesData([createMockGrocery({ id: "g1", version: 3 })], [])
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(renders).toBe(before);

      await act(async () => result.current.deleteGroceries(["g1"]));

      expect(_mockMutations.delete).toHaveBeenLastCalledWith(
        { groceries: [{ id: "g1", version: 3 }] },
        expect.any(Object)
      );
    });
  });

  describe("versioned mutation inputs", () => {
    it("passes the current grocery version on update", async () => {
      const grocery = createMockGrocery({ id: "g1", version: 4, name: "Milk" });

      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData([grocery], []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      await act(async () => result.current.updateGrocery("g1", "Oat milk"));

      expect(_mockMutations.update).toHaveBeenCalledWith(
        { groceryId: "g1", raw: "Oat milk", version: 4 },
        expect.any(Object)
      );
    });

    it("passes grocery versions on delete", async () => {
      const groceries = [
        createMockGrocery({ id: "g1", version: 2 }),
        createMockGrocery({ id: "g2", version: 5 }),
      ];

      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData(groceries, []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      await act(async () => result.current.deleteGroceries(["g1", "g2"]));

      expect(_mockMutations.delete).toHaveBeenCalledWith(
        {
          groceries: [
            { id: "g1", version: 2 },
            { id: "g2", version: 5 },
          ],
        },
        expect.any(Object)
      );
    });

    it("passes grocery and recurring versions when toggling a recurring grocery", async () => {
      const grocery = createMockGrocery({ id: "g1", version: 3, recurringGroceryId: "r1" });
      const recurring = createMockRecurringGrocery({ id: "r1", version: 7 });

      queryClient.setQueryData(
        ["groceries", "list"],
        createMockGroceriesData([grocery], [recurring])
      );

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      await act(async () => result.current.toggleRecurringGrocery("r1", "g1", true));

      expect(_mockMutations.checkRecurring).toHaveBeenCalledWith(
        {
          recurringGroceryId: "r1",
          recurringVersion: 7,
          groceryId: "g1",
          groceryVersion: 3,
          isDone: true,
        },
        expect.any(Object)
      );
    });

    it("sends an id/version snapshot when marking all groceries done in a store", async () => {
      const groceries = [
        createMockGrocery({ id: "g1", version: 2, storeId: "store-1", isDone: false }),
        createMockGrocery({ id: "g2", version: 5, storeId: "store-1", isDone: false }),
        createMockGrocery({ id: "g3", version: 8, storeId: "store-1", isDone: true }),
      ];

      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData(groceries, []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      await act(async () => result.current.markAllDoneInStore("store-1"));

      expect(_mockMutations.markAllDone).toHaveBeenCalledWith(
        {
          storeId: "store-1",
          groceries: [
            { id: "g1", version: 2 },
            { id: "g2", version: 5 },
          ],
        },
        expect.any(Object)
      );
    });

    it("clears a bulk removal with versions and takes the rows off the list at once", async () => {
      const groceries = [
        createMockGrocery({ id: "g1", version: 2 }),
        createMockGrocery({ id: "g2", version: 5, isDone: true }),
        createMockGrocery({ id: "g3", version: 8 }),
      ];

      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData(groceries, []));
      _mockMutations.clear.mockReturnValueOnce(new Promise(() => undefined));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() => result.current.clearGroceries(["g1", "g2"]));

      await vi.waitFor(() => expect(list()?.groceries.map((g) => g.id)).toEqual(["g3"]));
      expect(_mockMutations.clear).toHaveBeenCalledWith(
        {
          id: expect.any(String),
          groceries: [
            { id: "g1", version: 2 },
            { id: "g2", version: 5 },
          ],
        },
        expect.any(Object)
      );
      expect(_mockMutations.delete).not.toHaveBeenCalled();
    });

    it("clears the done groceries of a store, naming the Store for the server", async () => {
      const groceries = [
        createMockGrocery({ id: "g1", version: 2, storeId: "store-1", isDone: true }),
        createMockGrocery({ id: "g2", version: 5, storeId: "store-1", isDone: true }),
        createMockGrocery({ id: "g3", version: 8, storeId: "store-1", isDone: false }),
      ];

      queryClient.setQueryData(["groceries", "list"], createMockGroceriesData(groceries, []));

      const { result } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      await act(async () => result.current.clearDoneInStore("store-1"));

      expect(_mockMutations.clear).toHaveBeenCalledWith(
        {
          id: expect.any(String),
          groceries: [
            { id: "g1", version: 2 },
            { id: "g2", version: 5 },
          ],
          done: { storeId: "store-1" },
        },
        expect.any(Object)
      );
    });
  });
});
