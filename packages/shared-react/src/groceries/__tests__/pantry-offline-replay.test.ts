/** Pantry writes made offline, Queued by the real Outbox link as the app stores them, then replayed
 * in order against a server that folds and answers as the router does. */
import { act, renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryFoodSaveInput, PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import type { AppRouter } from "@norish/trpc/client";
import { usePantryMutations } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { pantryFoods } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import type { OutboxEntry } from "../../offline/outbox-types";
import { createOutboxLink } from "../../offline/outbox-link";
import { createOutboxStore } from "../../offline/outbox-store";
import { runReplayPass } from "../../offline/replay";
import { replayOutboxEntry } from "../../offline/replay-client";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient, savesOf } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "entries"]);
const OWNER = "u1";
const sends = vi.hoisted(() => ({ addFood: vi.fn(), saveFood: vi.fn() }));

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
        entries: { queryKey: () => PANTRY_KEY },
        addFood: procedure("addFood"),
        saveFood: procedure("saveFood"),
      },
    }),
  };
});

type M = ReturnType<typeof usePantryMutations>;
type Entries = PantryIngredientDto[];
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
/** "halfvolle" is milk, which only the server knows; the others a screen can tell too. */
const SPELLINGS = { halfvolle: "i-milk", melk: "i-milk", "olie om te bakken": "i-olie" };
const MILK_OR_MELK = { ...MILK, localeNames: { nl: "melk" } };
const OLIE = { ...MILK, ingredientId: "i-olie", name: "olie" };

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

  const replay = ({ addFood, saveFood }: ReturnType<typeof fakePantryServer>) => {
    const client = { pantry: { addFood: { mutate: addFood }, saveFood: { mutate: saveFood } } };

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
  /** A text added from the Pantry's field, which reads its commas. */
  const inField =
    (name: string, stock?: Partial<PantryStock>): Step =>
    (m) =>
      m.addPantryIngredient(name, name, stock, { splitCommas: true });
  /** A save of the milk as the screen then shows it, or of the row just added, the last. */
  const save =
    (
      saved: (entry: PantryIngredientDto, rows: PantryIngredientDto[]) => PantryFoodSaveInput
    ): Step =>
    (m, rows) =>
      m.savePantryFood(saved(rows.find((row) => row.id === "milk") ?? rows.at(-1)!, rows));
  const saveLast =
    (saved: (entry: PantryIngredientDto) => PantryFoodSaveInput): Step =>
    (m, rows) =>
      m.savePantryFood(saved(rows.at(-1)!));
  const edit = (change: Partial<PantryStock>) => save((entry) => savesOf.edit(entry, change));
  const usedUp = save(savesOf.useUp);
  const remove = save((_, rows) => savesOf.remove(...rows));
  const editLast = (change: Partial<PantryStock>) =>
    saveLast((entry) => savesOf.edit(entry, change));
  const usedUpLast = saveLast(savesOf.useUp);
  const removeLast = saveLast((entry) => savesOf.remove(entry));
  const { id: milkId, version: milkVersion } = MILK;
  /** Everything a panel can hold at once: two entries trade dates, a third is used up. */
  const several: Step = (m) =>
    m.savePantryFood({
      id: milkId,
      entries: [
        { id: milkId, version: milkVersion, edit: { expiryDate: LATER.expiryDate } },
        { id: "later", version: 1, edit: { expiryDate: MILK.expiryDate, amount: 7 } },
        { id: "undated", version: 1, used: true },
      ],
    });
  const UNDATED = { ...MILK, id: "undated", expiryDate: null };
  /** A save from the panel of the food "milk" is of, as the list shows it. */
  const panel =
    (saved: (entries: PantryIngredientDto[]) => PantryFoodSaveInput): Step =>
    (m, rows) =>
      m.savePantryFood(
        saved(pantryFoods(rows, "en").find(({ entries }) => entries.some(isMilk))!.entries)
      );
  /** Takes the one food listed out, from its panel. */
  const removeOnly: Step = (m, rows) => {
    const [food, another] = pantryFoods(rows, "en");

    expect(another).toBeUndefined();

    return m.savePantryFood(savesOf.remove(...food!.entries));
  };
  const isMilk = ({ id }: PantryIngredientDto) => id === "milk";
  const removeAll = panel((entries) => savesOf.remove(...entries));
  const editAll = panel((entries) => ({
    id: entries[0]!.id,
    entries: entries.map(({ id, version }, at) => ({ id, version, edit: { amount: at + 5 } })),
  }));
  const useTheSynced = panel((entries) => savesOf.useUp(entries.find(isMilk)!));

  it.each<[string, PantryIngredientDto[], Step[]]>([
    ["two adds in a row of a new food", [], [add(FRIDAY), add(FRIDAY)]],
    ["a folded add, then an edit", [MILK], [add(FRIDAY), edit({ amount: 8 })]],
    ["two edits", [MILK], [edit({ amount: 8 }), edit({ unit: null })]],
    ["an edit that folds", [LATER, MILK], [edit({ expiryDate: LATER.expiryDate })]],
    ["several changes of one food", [MILK, LATER, UNDATED], [several]],
    ["used up, then added to", [MILK], [usedUp, add(FRIDAY)]],
    [
      "used up, then restocked",
      [MILK],
      [usedUp, save(({ id }) => ({ id, entries: [], restock: { id: "restocked", ...FRIDAY } }))],
    ],
    ["restocked, then used up", [{ ...MILK, runOut: true, expiryDate: null }], [add(), usedUp]],
    ["one of two used up", [MILK, LATER], [usedUp]],
    ["a removed food", [MILK, LATER], [remove]],
    ["edited, then removed", [MILK, LATER], [edit({ amount: 8 }), remove]],
    ["added, edited, used up", [], [add(FRIDAY), editLast({ amount: 8 }), usedUpLast]],
    ["added, then removed", [], [typed("bread", FRIDAY), removeLast]],
    ["added, removed, added", [], [typed("bread"), removeLast, typed("bread", FRIDAY)]],
    ...[removeAll, editAll, useTheSynced].flatMap((write, at): [string, Entries, Step[]][] => {
      const named = ["removed", "edited", "the synced entry used up"][at]!;
      const monday = { amount: 3, expiryDate: "2026-12-21" };

      return [
        [`melk added to milk, then ${named}`, [MILK_OR_MELK], [typed("melk", monday), write]],
        [`olie added with a note, ${named}`, [OLIE], [typed("olie om te bakken", monday), write]],
      ];
    }),
    ...[FRIDAY, { amount: 3, expiryDate: "2026-12-21" }].flatMap(
      (second): [string, Entries, Step[]][] => {
        const [plain, noted] = ["olie", "olie om te bakken"] as const;
        const as = second === FRIDAY ? "with its date" : "with another date";

        return [
          [`a note, then its food ${as}`, [], [inField(noted, FRIDAY), inField(plain, second)]],
          [`a food, then its note ${as}`, [], [inField(plain, FRIDAY), inField(noted, second)]],
          [
            `a note, then its food ${as}, removed`,
            [],
            [inField(noted, FRIDAY), inField(plain, second), removeOnly],
          ],
        ];
      }
    ),
  ])("%s: the server ends up with what the screen showed", async (_, held, steps) => {
    const shown = await offline(held, steps);
    const server = fakePantryServer(held, SPELLINGS);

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
    const addFood = vi.fn(server.addFood);

    await replay({ ...server, addFood });
    const [list, line] = addFood.mock.calls.map(([input]) => input);

    expect(list).toMatchObject({ name: "bread, milk", splitCommas: true });
    expect(line).toMatchObject({ name: "onions, diced" });
    expect(line).not.toHaveProperty("splitCommas");
  });

  it("a save of which one entry changed meanwhile is parked whole, changing nothing", async () => {
    const held = [MILK, LATER, UNDATED];

    await offline(held, [several]);
    const server = fakePantryServer(held);

    server.change("undated", { amount: 5 });
    await expect(replay(server)).resolves.toMatchObject({
      removed: 0,
      conflicted: [expect.objectContaining({ path: "pantry.saveFood", entityId: "milk" })],
    });
    expect(server.rows()).toEqual([MILK, LATER, { ...UNDATED, amount: 5, version: 2 }]);
  });

  it.each<[string, Step]>([
    ["an edit", edit({ amount: 8 })],
    ["a use-up", usedUp],
    ["a removal", remove],
  ])("%s of an entry a housemate changed is parked as Conflicted", async (_, write) => {
    await offline([MILK], [write]);
    const server = fakePantryServer([MILK]);

    server.change("milk", { amount: 5 });

    await expect(replay(server)).resolves.toMatchObject({
      removed: 0,
      conflicted: [expect.objectContaining({ path: "pantry.saveFood", entityId: "milk" })],
    });
    expect((await store.forOwner(OWNER)).map((entry) => entry.status)).toEqual(["conflicted"]);
    expect(server.rows()).toEqual([{ ...MILK, amount: 5, version: 2 }]);
  });

  it("a removal of a food a housemate restocked is parked as Conflicted", async () => {
    const ranOut = { ...MILK, runOut: true, expiryDate: null };

    await offline([ranOut], [remove]);
    const server = fakePantryServer([ranOut]);

    await server.addFood({ id: "theirs", ingredientId: "i-milk", ...FRIDAY, amount: 4 });
    await expect(replay(server)).resolves.toMatchObject({ removed: 0, parked: 1 });
    expect(server.rows()).toMatchObject([{ id: "theirs", amount: 4, runOut: false }]);
  });

  it.each<[string, Step]>([
    [
      "from its panel",
      save(({ id }) => ({
        id,
        entries: [],
        restock: { id: "mine", ingredientId: "i-milk", ...FRIDAY },
      })),
    ],
    ["by an add", add(FRIDAY)],
  ])("a restock %s lands beside a housemate's, and its changes on it", async (_, restock) => {
    const ranOut = { ...MILK, runOut: true, expiryDate: null };

    await offline([ranOut], [restock, editLast({ amount: 6 })]);
    const server = fakePantryServer([ranOut]);

    await server.addFood({ id: "theirs", ingredientId: "i-milk", amount: 3 });
    await expect(replay(server)).resolves.toMatchObject({ removed: 2, parked: 0 });
    expect(server.rows()).toMatchObject([{ id: "theirs", amount: 3 }, { amount: 6 }]);
  });

  it.each<[string, Step, PantryIngredientDto[]]>([
    ["an edit", edit({ amount: 8 }), [MILK, LATER]],
    ["a use-up", usedUp, [MILK, LATER]],
    ["a removal", remove, [MILK, LATER]],
    ["a removal by a screen without the other", remove, [MILK]],
  ])("%s of an entry that folded away is parked as Conflicted", async (_, write, seen) => {
    await offline(seen, [write]);
    const server = fakePantryServer([MILK, LATER]);

    await server.saveFood(savesOf.edit(MILK, { expiryDate: LATER.expiryDate }));
    await expect(replay(server)).resolves.toMatchObject({ removed: 0, parked: 1 });
    expect(server.rows()).toMatchObject([{ id: "later", amount: 2 }]);
  });

  it("a removal of entries no longer there is parked, as they may be folded elsewhere", async () => {
    await offline([MILK], [remove]);

    await expect(replay(fakePantryServer([]))).resolves.toMatchObject({ removed: 0, parked: 1 });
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
