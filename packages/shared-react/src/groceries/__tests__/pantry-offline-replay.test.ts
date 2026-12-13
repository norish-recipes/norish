/**
 * Pantry writes made offline, replayed in order against a server with the repository's rules: the
 * folding rule, a bump per change, and a write at another version answering stale. Each write is
 * Queued by the real Outbox link, so it is stored as the app stores it.
 */
import { act, renderHook } from "@testing-library/react";
import { observable } from "@trpc/server/observable";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryEntryEdit, PantryEntryFields } from "@norish/shared/lib/pantry";
import { usePantryMutations } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { foldPantryAdd, foldPantryEdit, foldPantryUseUp } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OutboxEntry } from "../../offline/outbox-types";
import { createOutboxLink } from "../../offline/outbox-link";
import { createOutboxStore } from "../../offline/outbox-store";
import { runReplayPass } from "../../offline/replay";
import { replayOutboxEntry } from "../../offline/replay-client";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);
const TODAY = "2026-12-13";
const OWNER = "u1";
const sends = vi.hoisted(() => ({
  add: vi.fn(),
  edit: vi.fn(),
  markUsedUp: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../../config", () => ({ useSpellingRules: () => BASE_SPELLING_RULES }));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../../trpc", () => {
  const procedure = (mutationFn: (input: unknown) => unknown) => ({
    mutationOptions: (options?: object) => ({ ...options, mutationFn }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        list: { queryKey: () => PANTRY_KEY },
        add: procedure(sends.add),
        edit: procedure(sends.edit),
        markUsedUp: procedure(sends.markUsedUp),
        remove: procedure(sends.remove),
      },
    }),
  };
});

type M = ReturnType<typeof usePantryMutations>;

const MILK = createMockPantryIngredient({
  id: "milk",
  ingredientId: "i-milk",
  name: "milk",
  amount: 1,
  unit: "liter",
  expiryDate: "2026-12-18",
});
const PICKED_MILK = { ingredientId: "i-milk", name: "milk" };
const FRIDAY = { amount: 2, unit: "liter", expiryDate: "2026-12-18" };

/** One food's entries, kept by the rules the repository writes by. */
function serverOf(rows: PantryIngredientDto[]) {
  const db = new Map(rows.map((row) => [row.id, { ...row }]));
  const save = (id: string, fields: PantryEntryFields) => {
    const row = db.get(id)!;

    db.set(id, { ...row, ...fields, version: row.version + 1 });
  };
  const all = () => [...db.values()];
  const stale = (id: string, version: number) => db.get(id)?.version !== version;
  const client = {
    pantry: {
      add: {
        mutate: async ({
          id,
          amount = null,
          unit = null,
          expiryDate = null,
        }: PantryEntryEdit & { id: string }) => {
          const plan = foldPantryAdd(all(), { id, amount, unit, expiryDate }, TODAY);

          if (plan.action === "insert") db.set(id, { ...MILK, ...plan.fields, id, version: 1 });
          if (plan.action === "update") save(plan.entryId, plan.fields);

          return plan.entryId;
        },
      },
      edit: {
        mutate: async ({
          id,
          version,
          ...edit
        }: PantryEntryEdit & { id: string; version: number }) => {
          if (stale(id, version)) return { success: true, stale: true, id: null };
          const plan = foldPantryEdit(all(), id, edit);

          if (plan.action === "update") {
            if (plan.removeId) db.delete(plan.removeId);
            save(plan.entryId, plan.fields);
          }

          return { success: true, stale: false, id };
        },
      },
      markUsedUp: {
        mutate: async ({ id, version }: { id: string; version: number }) => {
          const plan = foldPantryUseUp(all(), id);

          if (plan.action === "noop") return { success: true, stale: false, id: null };
          if (stale(id, version)) return { success: true, stale: true, id: null };
          if (plan.action === "delete") db.delete(id);
          else save(id, plan.fields);

          return { success: true, stale: false, id };
        },
      },
    },
  };

  return { all, save, client };
}

describe("Pantry writes made offline, replayed", () => {
  const store = createOutboxStore(createMemoryStorage().outbox);
  const link = createOutboxLink({
    store,
    owner: () => OWNER,
    household: () => "h1",
    replayHeaderValue: "test-outbox",
  })({} as never);

  beforeEach(async () => {
    for (const entry of await store.loadAll()) await store.remove(entry.seq);
    for (const [path, send] of Object.entries(sends)) {
      send.mockReset();
      // Unreachable: the write fails as the transport fails it, and the Outbox link Queues it.
      send.mockImplementation(
        (input: unknown) =>
          new Promise<never>((_, reject) =>
            link({
              op: { id: 1, type: "mutation", path: `pantry.${path}`, input, context: {} },
              next: () =>
                observable((observer) => observer.error(new TypeError("Failed to fetch"))),
            } as never).subscribe({ error: reject })
          )
      );
    }
  });

  /** Makes the writes offline over `held`; answers what the screen then shows. */
  async function offline(held: PantryIngredientDto[], steps: Array<(m: M) => unknown>) {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(PANTRY_KEY, held);
    const { result } = renderHook(() => usePantryMutations(), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });

    for (const step of steps) {
      await act(async () => {
        await step(result.current);
        await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
      });
    }

    return queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)!;
  }

  const replay = (client: ReturnType<typeof serverOf>["client"]) =>
    runReplayPass({
      store,
      ownerId: OWNER,
      householdId: "h1",
      submit: (entry: OutboxEntry) => replayOutboxEntry(client, entry, "test-outbox"),
    });

  const add = (entry?: PantryEntryEdit) => (m: M) =>
    m.addPantryIngredient(PICKED_MILK, "milk", entry);
  const edit = (change: PantryEntryEdit) => (m: M) => m.editPantryIngredient("milk", change);
  const usedUp = (m: M) => m.markPantryIngredientUsedUp("milk");

  it.each<[string, PantryIngredientDto[], Array<(m: M) => unknown>]>([
    ["two adds in a row of a new food", [], [add(FRIDAY), add(FRIDAY)]],
    ["a folded add, then an edit", [MILK], [add(FRIDAY), edit({ amount: 8 })]],
    ["two edits", [MILK], [edit({ amount: 8 }), edit({ unit: null })]],
    ["used up, then restocked", [MILK], [usedUp, add(FRIDAY)]],
    ["restocked, then used up", [{ ...MILK, runOut: true, expiryDate: null }], [add(), usedUp]],
  ])("%s: the server ends up with what the screen showed", async (_, held, steps) => {
    const shown = await offline(held, steps);
    const server = serverOf(held);

    await expect(replay(server.client)).resolves.toMatchObject({
      removed: steps.length,
      parked: 0,
      conflicted: [],
    });
    const stock = (rows: PantryIngredientDto[]) =>
      rows.map(({ id, amount, unit, expiryDate, runOut, version }) => ({
        id,
        amount,
        unit,
        expiryDate,
        runOut,
        version,
      }));

    expect(stock(server.all())).toEqual(stock(shown));
  });

  it.each([
    ["an edit", "pantry.edit", edit({ amount: 8 })],
    ["a use-up", "pantry.markUsedUp", usedUp],
  ])("%s of an entry a housemate changed is parked as Conflicted", async (_, path, write) => {
    await offline([MILK], [write]);
    const server = serverOf([MILK]);

    server.save("milk", { ...MILK, amount: 5 });

    await expect(replay(server.client)).resolves.toMatchObject({
      removed: 0,
      conflicted: [expect.objectContaining({ path, entityId: "milk" })],
    });
    expect((await store.forOwner(OWNER)).map((entry) => entry.status)).toEqual(["conflicted"]);
    expect(server.all()).toEqual([{ ...MILK, amount: 5, version: 2 }]);
  });
});
