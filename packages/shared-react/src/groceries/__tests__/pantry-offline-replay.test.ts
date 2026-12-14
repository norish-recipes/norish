/** Pantry writes made offline, Queued by the real Outbox link as the app stores them, then replayed
 * in order against a server that folds and answers as the router does. */
import { act, renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { usePantryMutations } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OutboxEntry } from "../../offline/outbox-types";
import { createOutboxLink } from "../../offline/outbox-link";
import { createOutboxStore } from "../../offline/outbox-store";
import { runReplayPass } from "../../offline/replay";
import { replayOutboxEntry } from "../../offline/replay-client";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);
const OWNER = "u1";
const sends = vi.hoisted(() => ({
  add: vi.fn(),
  edit: vi.fn(),
  markUsedUp: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({ units: {} }),
}));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../../trpc", () => {
  const procedure = (name: keyof typeof sends) => ({
    mutationOptions: (options?: object) => ({
      ...options,
      mutationKey: [["pantry", name]],
      mutationFn: sends[name],
    }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        pathKey: () => [["pantry"]],
        list: { queryKey: () => PANTRY_KEY },
        add: procedure("add"),
        edit: procedure("edit"),
        markUsedUp: procedure("markUsedUp"),
        remove: procedure("remove"),
      },
    }),
  };
});

type M = ReturnType<typeof usePantryMutations>;
type Step = (m: M, rows: PantryIngredientDto[]) => unknown;

const MILK = createMockPantryIngredient({
  id: "milk",
  ingredientId: "i-milk",
  name: "milk",
  amount: 1,
  unit: "liter",
  expiryDate: "2026-12-18",
});
const LATER = { ...MILK, id: "later", expiryDate: "2026-12-22" };
const PICKED_MILK = { ingredientId: "i-milk", name: "milk" };
const FRIDAY = { amount: 2, unit: "liter", expiryDate: "2026-12-18" };
/** "halfvolle" is milk, which only the server knows. */
const SPELLINGS = { halfvolle: "i-milk" };

describe("Pantry writes made offline, replayed", () => {
  const store = createOutboxStore(createMemoryStorage().outbox);
  const link = createOutboxLink<AppRouter>({
    store,
    owner: () => OWNER,
    household: () => "h1",
    replayHeaderValue: "test-outbox",
  })({});

  beforeEach(async () => {
    for (const entry of await store.loadAll()) await store.remove(entry.seq);
    for (const [path, send] of Object.entries(sends)) {
      send.mockReset();
      // Unreachable: the write fails as the transport fails it, and the Outbox link Queues it.
      send.mockImplementation(
        (input: unknown) =>
          new Promise<never>((_, reject) =>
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
                observable((observer) =>
                  observer.error(TRPCClientError.from(new TypeError("Failed to fetch")))
                ),
            }).subscribe({ error: reject })
          )
      );
    }
  });

  /** Makes the writes offline over `held`; answers what the screen then shows. */
  async function offline(held: PantryIngredientDto[], steps: Step[]) {
    const queryClient = createTestQueryClient();
    const rows = () => queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)!;

    queryClient.setQueryData(PANTRY_KEY, held);
    const { result } = renderHook(() => usePantryMutations(), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });

    for (const step of steps) {
      await act(async () => {
        await step(result.current, rows());
        await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
      });
    }

    return rows();
  }

  const replay = ({ add, edit, markUsedUp, remove }: ReturnType<typeof fakePantryServer>) => {
    const client = {
      pantry: {
        add: { mutate: add },
        edit: { mutate: edit },
        markUsedUp: { mutate: markUsedUp },
        remove: { mutate: remove },
      },
    };

    return runReplayPass({
      store,
      ownerId: OWNER,
      householdId: "h1",
      submit: (entry: OutboxEntry) => replayOutboxEntry(client, entry, "test-outbox"),
    });
  };

  const add =
    (stock?: Partial<PantryStock>): Step =>
    (m) =>
      m.addPantryIngredient(PICKED_MILK, "milk", stock);
  const typed =
    (name: string, stock?: Partial<PantryStock>): Step =>
    (m) =>
      m.addPantryIngredient(name, name, stock);
  const edit =
    (change: Partial<PantryStock>): Step =>
    (m) =>
      m.editPantryIngredient("milk", change);
  const usedUp: Step = (m) => m.markPantryIngredientUsedUp("milk");
  const remove: Step = (m) => m.removePantryFood("milk");
  // The last row: the one just added, under its tentative id.
  const editLast =
    (change: Partial<PantryStock>): Step =>
    (m, rows) =>
      m.editPantryIngredient(rows.at(-1)!.id, change);
  const usedUpLast: Step = (m, rows) => m.markPantryIngredientUsedUp(rows.at(-1)!.id);
  const removeLast: Step = (m, rows) => m.removePantryFood(rows.at(-1)!.id);

  it.each<[string, PantryIngredientDto[], Step[]]>([
    ["two adds in a row of a new food", [], [add(FRIDAY), add(FRIDAY)]],
    ["a folded add, then an edit", [MILK], [add(FRIDAY), edit({ amount: 8 })]],
    ["two edits", [MILK], [edit({ amount: 8 }), edit({ unit: null })]],
    ["an edit that folds", [LATER, MILK], [edit({ expiryDate: LATER.expiryDate })]],
    ["used up, then restocked", [MILK], [usedUp, add(FRIDAY)]],
    ["restocked, then used up", [{ ...MILK, runOut: true, expiryDate: null }], [add(), usedUp]],
    ["one of two used up", [MILK, LATER], [usedUp]],
    ["a removed food", [MILK, LATER], [remove]],
    ["edited, then removed", [MILK, LATER], [edit({ amount: 8 }), remove]],
    ["added, edited, used up", [], [add(FRIDAY), editLast({ amount: 8 }), usedUpLast]],
    ["added, then removed", [], [typed("bread", FRIDAY), removeLast]],
    ["added, removed, added", [], [typed("bread"), removeLast, typed("bread", FRIDAY)]],
  ])("%s: the server ends up with what the screen showed", async (_, held, steps) => {
    const shown = await offline(held, steps);
    const server = fakePantryServer(held);

    await expect(replay(server)).resolves.toMatchObject({
      removed: steps.length,
      parked: 0,
      conflicted: [],
    });
    const stock = (rows: readonly PantryIngredientDto[]) =>
      rows.map(({ id, amount, unit, expiryDate, runOut, version }) => ({
        id,
        amount,
        unit,
        expiryDate,
        runOut,
        version,
      }));

    expect(stock(server.rows())).toEqual(stock(shown));
  });

  it("a typed add is replayed with its commas read as they were when it was made", async () => {
    await offline(
      [],
      [
        (m) => m.addPantryIngredient("bread, milk", "bread, milk", {}, { splitCommas: true }),
        typed("onions, diced"),
      ]
    );
    const server = fakePantryServer([]);
    const add = vi.fn(server.add);

    await replay({ ...server, add });
    const [list, line] = add.mock.calls.map(([input]) => input);

    expect(list).toMatchObject({ name: "bread, milk", splitCommas: true });
    expect(line).toMatchObject({ name: "onions, diced" });
    expect(line).not.toHaveProperty("splitCommas");
  });

  it.each<[string, string, Step]>([
    ["an edit", "pantry.edit", edit({ amount: 8 })],
    ["a use-up", "pantry.markUsedUp", usedUp],
    ["a removal", "pantry.remove", remove],
  ])("%s of an entry a housemate changed is parked as Conflicted", async (_, path, write) => {
    await offline([MILK], [write]);
    const server = fakePantryServer([MILK]);

    server.change("milk", { amount: 5 });

    await expect(replay(server)).resolves.toMatchObject({
      removed: 0,
      conflicted: [expect.objectContaining({ path, entityId: "milk" })],
    });
    expect((await store.forOwner(OWNER)).map((entry) => entry.status)).toEqual(["conflicted"]);
    expect(server.rows()).toEqual([{ ...MILK, amount: 5, version: 2 }]);
  });

  it("a removal of a food a housemate restocked under its id is parked as Conflicted", async () => {
    const ranOut = { ...MILK, runOut: true, expiryDate: null };

    await offline([ranOut], [remove]);
    const server = fakePantryServer([ranOut]);

    await server.add({ id: "theirs", ingredientId: "i-milk", ...FRIDAY, amount: 4 });
    await expect(replay(server)).resolves.toMatchObject({ removed: 0, parked: 1 });
    expect(server.rows()).toMatchObject([{ id: "milk", amount: 4, runOut: false }]);
  });

  it.each<[string, Step]>([
    ["an edit", edit({ amount: 8 })],
    ["a use-up", usedUp],
  ])("%s of an entry that folded away is parked as Conflicted", async (_, write) => {
    await offline([MILK, LATER], [write]);
    const server = fakePantryServer([MILK, LATER]);

    await server.edit({ id: "milk", version: 1, expiryDate: LATER.expiryDate });
    await expect(replay(server)).resolves.toMatchObject({ removed: 0, parked: 1 });
    expect(server.rows()).toMatchObject([{ id: "later", amount: 2 }]);
  });

  it("a removal of a food already gone is done", async () => {
    await offline([MILK], [remove]);

    await expect(replay(fakePantryServer([]))).resolves.toMatchObject({ removed: 1, parked: 0 });
  });

  it.each<[string, Step]>([
    ["an edit", editLast({ amount: 8 })],
    ["a use-up", usedUpLast],
    ["a removal", removeLast],
  ])("%s of an add the server folded elsewhere is parked, changing no entry", async (_, write) => {
    await offline([MILK], [typed("halfvolle", FRIDAY), write]);
    const server = fakePantryServer([MILK], SPELLINGS);

    await expect(replay(server)).resolves.toMatchObject({
      removed: 1,
      conflicted: [expect.anything()],
    });
    expect(server.rows()).toEqual([{ ...MILK, amount: 3, version: 2 }]);
  });
});
