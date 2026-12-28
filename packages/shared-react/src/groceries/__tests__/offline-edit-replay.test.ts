/**
 * Grocery writes made offline, replayed in order against a server with the repository's version
 * rules: a write at the row's version stores and bumps it, a create shifts its Store's open lines
 * without bumping them, and a write at another version changes nothing and answers `stale: true`.
 * The fake only models the shift; packages/db's groceries-create test guards the real one.
 */
import type { inferRouterOutputs } from "@trpc/server";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@norish/trpc/client";
import { useGroceriesMutations } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { GroceryDeleteSchema } from "@norish/shared/contracts/zod";

import type { OutboxEntry } from "../../offline/outbox-types";
import { createOutboxStore } from "../../offline/outbox-store";
import { runReplayPass } from "../../offline/replay";
import { replayOutboxEntry } from "../../offline/replay-client";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { createMockGroceriesData, createMockGrocery } from "./test-utils";

const sends = vi.hoisted(() => ({
  create: vi.fn(),
  toggle: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  clear: vi.fn(),
  undoClear: vi.fn(),
}));

const procedure = (mutationFn: (input: unknown) => unknown) => ({
  mutationOptions: (options?: object) => ({ ...options, mutationFn }),
});
const unused = procedure(vi.fn());

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    groceries: {
      list: { queryKey: () => ["groceries", "list"] },
      create: procedure(sends.create),
      toggle: procedure(sends.toggle),
      update: procedure(sends.update),
      delete: procedure(sends.delete),
      clear: procedure(sends.clear),
      undoAdd: unused,
      undoClear: procedure(sends.undoClear),
      createRecurring: unused,
      updateRecurring: unused,
      deleteRecurring: unused,
      detachRecurring: unused,
      checkRecurring: unused,
      markAllDone: unused,
      assignToStore: unused,
      reorderInStore: unused,
    },
  }),
}));

vi.mock("../../config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units, isLoading: false, error: null }) };
});

type Answers = inferRouterOutputs<AppRouter>["groceries"];
type Row = {
  name: string;
  version: number;
  isDone: boolean;
  storeId: string | null;
  sortOrder: number;
};
type M = ReturnType<typeof useGroceriesMutations>;

const OWNER = "u1";
// Ids as the procedures' schema accepts them.
const MILK = "00000000-0000-4000-8000-000000000001";
const EGGS = "00000000-0000-4000-8000-000000000002";

function serverOf(rows: Record<string, Row>) {
  const db = new Map(Object.entries(rows).map(([id, row]) => [id, { ...row }]));
  const stale = (id: string, version: number) => db.get(id)?.version !== version;
  const write = (id: string, change: Partial<Row>) => {
    const row = db.get(id)!;

    Object.assign(row, change, { version: row.version + 1 });
  };
  const cleared = new Map<string, Array<[string, Row]>>();
  const archived: Array<ReturnType<typeof GroceryDeleteSchema.parse>> = [];
  const client = {
    groceries: {
      create: {
        mutate: async (input: Array<{ id: string; name: string; storeId: string | null }>) => {
          for (const { id, name, storeId } of input) {
            for (const row of db.values()) {
              if (!row.isDone && row.storeId === storeId) row.sortOrder += 1;
            }
            db.set(id, { name, version: 1, isDone: false, storeId, sortOrder: 0 });
          }

          return { ids: input.map(({ id }) => id) };
        },
      },
      toggle: {
        mutate: async (input: {
          groceries: Array<{ id: string; version: number }>;
          isDone: boolean;
        }): Promise<Answers["toggle"]> => {
          const current = input.groceries.filter(({ id, version }) => !stale(id, version));

          for (const { id } of current) write(id, { isDone: input.isDone });

          return { success: true, stale: current.length < input.groceries.length };
        },
      },
      // Both read their input through the procedures' own schema, as the server does.
      delete: {
        mutate: async (input: unknown): Promise<Answers["delete"]> => {
          for (const { id } of GroceryDeleteSchema.parse(input).groceries) db.delete(id);

          return { success: true, stale: false };
        },
      },
      clear: {
        mutate: async (input: unknown): Promise<Answers["clear"]> => {
          const { id, groceries } = GroceryDeleteSchema.parse(input);

          archived.push(GroceryDeleteSchema.parse(input));
          cleared.set(
            id!,
            groceries.flatMap((line) => (db.has(line.id) ? [[line.id, db.get(line.id)!]] : []))
          );

          return client.groceries.delete.mutate(input);
        },
      },
      undoClear: {
        mutate: async (input: { clearId: string }) => {
          for (const [id, row] of cleared.get(input.clearId) ?? []) {
            db.set(id, { ...row, version: row.version + 1 });
          }
          cleared.delete(input.clearId);

          return { restoredGroceries: [], updatedGroceries: [], deletedIds: [] };
        },
      },
      update: {
        mutate: async (input: {
          groceryId: string;
          raw: string;
          version: number;
        }): Promise<Answers["update"]> => {
          if (stale(input.groceryId, input.version)) return { success: true, stale: true };
          write(input.groceryId, { name: input.raw });

          return { success: true, stale: false };
        },
      },
    },
  };

  return { db, client, archived };
}

describe("grocery writes made offline, replayed", () => {
  const store = createOutboxStore(createMemoryStorage().outbox);
  const adapter = fakePlatformAdapter();
  let queued = 0;

  beforeEach(async () => {
    for (const entry of await store.loadAll()) await store.remove(entry.seq);
    for (const [path, send] of Object.entries(sends)) {
      send.mockReset();
      // Unreachable: the write is Queued, as the Outbox link admits it.
      send.mockImplementation(async (input: unknown) => {
        queued += 1;
        await store.enqueue({
          id: `entry-${queued}`,
          ownerId: OWNER,
          householdId: "h1",
          path: `groceries.${path}`,
          input: structuredClone(input),
          entityId: null,
          operationId: null,
          headers: {},
        });
        throw new TypeError("Failed to fetch");
      });
    }
  });

  const rows = (): Record<string, Row> => ({
    [MILK]: { name: "Milk", version: 1, isDone: false, storeId: null, sortOrder: 0 },
    [EGGS]: { name: "Eggs", version: 1, isDone: false, storeId: null, sortOrder: 1 },
  });

  async function offline(steps: Array<(m: M) => void>) {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(
      ["groceries", "list"],
      createMockGroceriesData(
        Object.entries(rows()).map(([id, row]) => createMockGrocery({ id, ...row }))
      )
    );

    for (const step of steps) {
      const { result, unmount } = renderHook(() => useGroceriesMutations(), {
        wrapper: createTestWrapper(queryClient, adapter),
      });

      act(() => step(result.current));
      await act(async () => {
        await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
      });
      unmount();
    }
  }

  const replay = (client: ReturnType<typeof serverOf>["client"]) =>
    runReplayPass({
      store,
      ownerId: OWNER,
      householdId: "h1",
      submit: (entry: OutboxEntry) => replayOutboxEntry(client, entry, "test-outbox"),
    });

  const edit = (m: M) => m.updateGrocery(MILK, "Oat milk");
  const add = (m: M) => m.createGrocery("Bread");
  const tickOther = (m: M) => m.toggleGroceries([EGGS], true);

  it.each([
    ["add, then edit", [add, edit]],
    ["tick another line, add, edit", [tickOther, add, edit]],
  ])("%s: every write is stored and the name stays", async (_, steps) => {
    await offline(steps);
    const server = serverOf(rows());

    const pass = await replay(server.client);

    expect(pass).toMatchObject({ removed: steps.length, parked: 0, conflicted: [] });
    expect(server.db.get(MILK)).toMatchObject({ name: "Oat milk", version: 2, sortOrder: 1 });
  });

  it("replays a queued bulk removal as a clear and a single delete as a delete", async () => {
    await offline([(m) => m.clearGroceries([MILK]), (m) => m.deleteGroceries([EGGS])]);
    const server = serverOf(rows());

    const pass = await replay(server.client);

    expect(pass).toMatchObject({ removed: 2, parked: 0, conflicted: [] });
    expect(server.archived).toEqual([
      { id: expect.any(String), groceries: [{ id: MILK, version: 1 }] },
    ]);
    expect([server.db.has(MILK), server.db.has(EGGS)]).toEqual([false, false]);
  });

  it("replays a queued Delete done with its condition, for the server to check", async () => {
    await offline([tickOther, (m) => m.clearDoneInStore(null)]);
    const server = serverOf(rows());

    await replay(server.client);

    expect(server.archived).toEqual([
      {
        id: expect.any(String),
        groceries: [{ id: EGGS, version: 2 }],
        done: { storeId: null },
      },
    ]);
  });

  const eggs = expect.objectContaining({ name: "Eggs", version: 2, isDone: false });
  const milk = expect.objectContaining({ name: "Milk", version: 2, isDone: false });

  it.each<[string, (m: M) => void, unknown[]]>([
    [
      "tick",
      tickOther,
      [
        [MILK, milk],
        [EGGS, expect.objectContaining({ version: 3, isDone: true })],
      ],
    ],
    ["delete", (m) => m.deleteGroceries([EGGS]), [[MILK, milk]]],
    ["clear", (m) => m.clearGroceries([MILK]), [[EGGS, eggs]]],
  ])(
    "replays a queued clear, its Undo and a %s of a line that came back, in that order",
    async (_what, write, left) => {
      const { toast } = adapter;

      await offline([
        (m) => m.clearGroceries(),
        () => vi.mocked(toast.show).mock.lastCall![0].onActionPress!(),
        write,
      ]);
      const server = serverOf(rows());
      const pass = await replay(server.client);

      expect(pass).toMatchObject({ removed: 3, parked: 0, conflicted: [] });
      expect([...server.db]).toEqual(left);
    }
  );

  it("parks an edit as Conflicted when another member changed the line meanwhile", async () => {
    await offline([edit]);
    const server = serverOf(rows());

    server.db.get(MILK)!.version = 2;
    const pass = await replay(server.client);

    expect(pass.conflicted.map((entry) => entry.path)).toEqual(["groceries.update"]);
    expect(server.db.get(MILK)?.name).toBe("Milk");
    expect((await store.forOwner(OWNER, "conflicted")).map((entry) => entry.path)).toEqual([
      "groceries.update",
    ]);
  });
});
