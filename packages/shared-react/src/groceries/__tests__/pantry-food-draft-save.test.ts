/** What one Save of a food's panel leaves in the Pantry: the real draft and writes, against a server
 * that folds and answers as the router does. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { PANTRY_SAVE_ENTRIES_MAX, pantryStock } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { usePantryFoodDraft } from "../use-pantry-food-draft";
import { fakePantryServer } from "./fake-pantry-server";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "entries"]);
const mocks = vi.hoisted(() => ({
  addFood: vi.fn(),
  saveFood: vi.fn(),
  put: vi.fn(),
}));

vi.mock("../../config", () => ({
  useSpellingRules: () => BASE_SPELLING_RULES,
  useUnitsQuery: () => ({ units: {} }),
}));
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../use-groceries-query", () => ({ useLinesOnTheList: () => [] }));
vi.mock("../use-grocery-edit", () => ({ useDeleteGrocery: () => vi.fn() }));
vi.mock("../use-put-on-the-list", () => ({ usePutOnTheList: () => ({ put: mocks.put }) }));
vi.mock("../../trpc", () => {
  const procedure = (name: "addFood" | "saveFood") => ({
    mutationOptions: (options?: object) => ({
      ...options,
      mutationKey: [["pantry", name]],
      mutationFn: mocks[name],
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

const egg = (id: string, over: Partial<PantryIngredientDto> = {}) =>
  createMockPantryIngredient({ id, ingredientId: "i-egg", name: "egg", ...over });
const MONDAY = "2026-12-14";
const TUESDAY = "2026-12-15";
const WEDNESDAY = "2026-12-16";

/** The panel of a food held as `held`, whose writes a server over the same rows answers. */
function open(held: PantryIngredientDto[]) {
  const queryClient = createTestQueryClient();
  const server = fakePantryServer(held);
  const platform = fakePlatformAdapter();
  const { result, rerender } = renderHook(
    (entries: PantryIngredientDto[]) => usePantryFoodDraft(entries[0]!, "en", entries),
    { initialProps: held, wrapper: createTestWrapper(queryClient, platform) }
  );

  queryClient.setQueryData(PANTRY_KEY, held);
  mocks.saveFood.mockImplementation((input) => server.saveFood(input));

  /** What the server holds now, as realtime brings it to this screen. */
  const land = () => {
    queryClient.setQueryData(PANTRY_KEY, server.rows());
    rerender(server.rows());
  };

  return {
    result,
    server,
    platform,
    shown: () => queryClient.getQueryData<PantryIngredientDto[]>(PANTRY_KEY),
    /** A housemate's change. */
    housemate: (id: string, fields: Partial<PantryIngredientDto>) => {
      server.change(id, fields);
      land();
    },
    /** A housemate's entry beside these. */
    add: (entry: PantryIngredientDto) => {
      server.put(entry);
      land();
    },
    save: async () => {
      act(() => result.current.save());
      await act(() => vi.waitFor(() => expect(queryClient.isMutating()).toBe(0)));

      return server
        .rows()
        .map(({ amount, expiryDate, runOut }) => [amount, runOut ? "run out" : expiryDate])
        .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    },
  };
}

describe("saving a food's panel", () => {
  beforeEach(() => vi.clearAllMocks());

  const two = egg("mon", { amount: 2, expiryDate: MONDAY });
  const three = egg("tue", { amount: 3, expiryDate: TUESDAY });

  it.each([
    [
      "an edit",
      (panel: ReturnType<typeof open>) =>
        panel.result.current.setEdit(two, { ...pantryStock(two), amount: 9 }),
    ],
    ["a use-up", (panel: ReturnType<typeof open>) => panel.result.current.setUsed(two, true)],
  ])("refuses %s of an entry a housemate changed since", async (_, change) => {
    const panel = open([two, three]);

    act(() => change(panel));
    panel.housemate("mon", { amount: 12 });

    await expect(panel.save()).resolves.toEqual([
      [12, MONDAY],
      [3, TUESDAY],
    ]);
    expect(panel.platform.showError).toHaveBeenCalledWith(
      "common.changedElsewhere.title",
      expect.any(String)
    );
  });

  it.each<[string, Record<string, string>, unknown]>([
    [
      "into the place another leaves",
      { mon: TUESDAY, tue: WEDNESDAY },
      [
        [2, TUESDAY],
        [3, WEDNESDAY],
      ],
    ],
    [
      "into each other's place",
      { mon: TUESDAY, tue: MONDAY },
      [
        [3, MONDAY],
        [2, TUESDAY],
      ],
    ],
    ["into one place", { mon: WEDNESDAY, tue: WEDNESDAY }, [[5, WEDNESDAY]]],
  ])("moves two entries %s", async (_, moves, left) => {
    const panel = open([two, three]);

    for (const entry of [two, three])
      act(() =>
        panel.result.current.setEdit(entry, {
          ...pantryStock(entry),
          expiryDate: moves[entry.id]!,
        })
      );

    await expect(panel.save()).resolves.toEqual(left);
    expect(panel.platform.showError).not.toHaveBeenCalled();
  });

  it("trades two dates as a third entry takes any date", async () => {
    const past = "2000-01-01";
    const panel = open([two, three, egg("wed", { amount: 4, expiryDate: WEDNESDAY })]);
    const to = { mon: TUESDAY, tue: MONDAY, wed: past };

    for (const entry of panel.server.rows())
      act(() =>
        panel.result.current.setEdit(entry, {
          ...pantryStock(entry),
          expiryDate: to[entry.id as keyof typeof to],
        })
      );

    await expect(panel.save()).resolves.toEqual([
      [4, past],
      [3, MONDAY],
      [2, TUESDAY],
    ]);
    expect(mocks.saveFood).toHaveBeenCalledTimes(1);
  });

  it.each<[string, string, number, unknown]>([
    [
      "the second",
      "tue",
      4,
      [
        [2, MONDAY],
        [4, TUESDAY],
      ],
    ],
    [
      "the first",
      "mon",
      12,
      [
        [12, MONDAY],
        [3, TUESDAY],
      ],
    ],
  ])(
    "changes nothing trading places when a housemate changed %s unseen",
    async (_, id, amount, left) => {
      const panel = open([two, three]);

      act(() =>
        panel.result.current.setEdit(two, { ...pantryStock(two), expiryDate: three.expiryDate })
      );
      act(() =>
        panel.result.current.setEdit(three, { ...pantryStock(three), expiryDate: two.expiryDate })
      );
      panel.server.change(id, { amount });

      await expect(panel.save()).resolves.toEqual(left);
      expect(panel.platform.showError).toHaveBeenCalled();
    }
  );

  type Panel = ReturnType<typeof open>["result"]["current"];

  it.each<[string, (panel: Panel) => void, (panel: Panel, now: PantryIngredientDto) => void]>([
    [
      "edited again",
      (panel) => panel.setEdit(two, { ...pantryStock(two), amount: 3 }),
      (panel, now) =>
        panel.setEdit(now, { ...pantryStock(panel.asEdited(now)), expiryDate: WEDNESDAY }),
    ],
    [
      "edited, then used",
      (panel) => panel.setEdit(two, { ...pantryStock(two), amount: 3 }),
      (panel, now) => panel.setUsed(now, true),
    ],
  ])("keeps the version an entry was first changed at: %s", async (_, before, after) => {
    const panel = open([two]);

    act(() => before(panel.result.current));
    panel.housemate("mon", { amount: 12 });
    act(() => after(panel.result.current, panel.server.rows()[0]!));

    await expect(panel.save()).resolves.toEqual([[12, MONDAY]]);
    expect(panel.platform.showError).toHaveBeenCalledWith(
      "common.changedElsewhere.title",
      expect.any(String)
    );
  });

  it.each<[string, (panel: Panel) => void]>([
    [
      "used, then taken back",
      (panel) => {
        panel.setUsed(two, true);
        panel.setUsed(two, false);
      },
    ],
    [
      "edited, then put back",
      (panel) => {
        panel.setEdit(two, { ...pantryStock(two), amount: 3 });
        panel.setEdit(two, pantryStock(two));
      },
    ],
  ])("starts afresh from the entry as it now is, once %s", async (_, undone) => {
    const panel = open([two]);

    act(() => undone(panel.result.current));
    expect(panel.result.current.dirty).toBe(false);
    panel.housemate("mon", { amount: 12 });
    const now = panel.server.rows()[0]!;

    act(() => panel.result.current.setEdit(now, { ...pantryStock(now), amount: 11 }));
    await expect(panel.save()).resolves.toEqual([[11, MONDAY]]);
    expect(panel.platform.showError).not.toHaveBeenCalled();
  });

  it.each<[string, (panel: ReturnType<typeof open>) => void]>([
    ["changed", ({ housemate }) => housemate("mon", { amount: 12 })],
    ["restocked", ({ housemate }) => housemate("out", { amount: 12, runOut: false })],
    ["added to", ({ add }) => add(egg("wed", { amount: 4, expiryDate: WEDNESDAY }))],
  ])("removes no food a housemate %s after Remove was pressed", async (how, meanwhile) => {
    const panel = open(how === "restocked" ? [egg("out", { amount: 6, runOut: true })] : [two]);

    act(() => panel.result.current.setKeep(false));
    act(() => meanwhile(panel));
    const before = panel.server.rows();

    await panel.save();
    expect(panel.server.rows()).toEqual(before);
    expect(panel.platform.showError).toHaveBeenCalledWith(
      "common.changedElsewhere.title",
      expect.any(String)
    );
  });

  it("removes the food as it is when Remove is pressed afresh", async () => {
    const panel = open([two]);

    act(() => panel.result.current.setKeep(false));
    act(() => panel.result.current.setKeep(true));
    act(() => panel.housemate("mon", { amount: 12 }));
    act(() => panel.result.current.setKeep(false));

    await expect(panel.save()).resolves.toEqual([]);
    expect(panel.platform.showError).not.toHaveBeenCalled();
  });

  it("removes a food of as many entries as a Save takes, and refuses one more unshown", async () => {
    const eggs = (count: number) =>
      Array.from({ length: count }, (_, at) => egg(`egg-${at}`, { unit: `box ${at}` }));
    const full = open(eggs(PANTRY_SAVE_ENTRIES_MAX));

    act(() => full.result.current.setKeep(false));
    await expect(full.save()).resolves.toEqual([]);

    const over = open(eggs(PANTRY_SAVE_ENTRIES_MAX + 1));

    mocks.saveFood.mockClear();
    act(() => over.result.current.setKeep(false));
    await over.save();
    expect(over.shown()).toHaveLength(PANTRY_SAVE_ENTRIES_MAX + 1);
    expect(mocks.saveFood).not.toHaveBeenCalled();
    expect(over.platform.showError).toHaveBeenCalledWith(
      "common.changedElsewhere.title",
      expect.any(String)
    );
  });

  it("removes no food an entry of which was changed here before a housemate changed it", async () => {
    const panel = open([two]);

    act(() => panel.result.current.setUsed(two, true));
    act(() => panel.housemate("mon", { amount: 12 }));
    act(() => panel.result.current.setKeep(false));

    await expect(panel.save()).resolves.toEqual([[12, MONDAY]]);
  });

  it("changes nothing on the list where the Pantry's save is refused before it is sent", async () => {
    const panel = open([two]);

    act(() => panel.result.current.setUsed(two, true));
    act(() => panel.result.current.setInGroceries(true));
    act(() => panel.housemate("mon", { amount: 12 }));
    await panel.save();

    expect(mocks.saveFood).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it("puts a food used up in the same Save on the list with the amount it had", async () => {
    const panel = open([two]);

    act(() => panel.result.current.setUsed(two, true));
    act(() => panel.result.current.setInGroceries(true));
    await panel.save();

    expect(mocks.put).toHaveBeenCalledWith(expect.objectContaining({ amount: 2, runOut: true }));
  });

  it("puts the amount the run-out food keeps on the list, where two used up tie on date", async () => {
    const tied = [egg("b", { amount: 2, unit: "kilogram" }), egg("a", { amount: 5, unit: "gram" })];

    for (const held of [tied, [...tied].reverse()]) {
      mocks.put.mockClear();
      const panel = open(held);

      for (const entry of held) act(() => panel.result.current.setUsed(entry, true));
      act(() => panel.result.current.setInGroceries(true));
      await panel.save();

      expect(panel.server.rows()).toMatchObject([{ id: "b", amount: 2, runOut: true }]);
      expect(mocks.put).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 2, unit: "kilogram", runOut: true })
      );
    }
  });

  it("adds a restock to what a housemate restocked while it was held", async () => {
    const panel = open([egg("out", { amount: 6, runOut: true })]);

    act(() => panel.result.current.setRestock({ amount: 4, unit: null, expiryDate: TUESDAY }));
    panel.housemate("out", { amount: 12, expiryDate: MONDAY, runOut: false });

    expect(await panel.save()).toEqual([
      [12, MONDAY],
      [4, TUESDAY],
    ]);
  });

  it("restocks with everything else on Save, not before", async () => {
    const out = egg("out", { amount: 6, runOut: true });
    const panel = open([out]);

    act(() => panel.result.current.setRestock({ amount: 12, unit: null, expiryDate: WEDNESDAY }));
    act(() => panel.result.current.setInGroceries(true));
    expect(panel.result.current).toMatchObject({ dirty: true });
    expect(mocks.saveFood).not.toHaveBeenCalled();

    await expect(panel.save()).resolves.toEqual([[12, WEDNESDAY]]);
    // Restocked, it is no food that ran out: its name alone goes on the list.
    expect(mocks.put).toHaveBeenCalledWith(expect.objectContaining({ runOut: false }));
  });

  it("keeps the draft of a food added offline as it syncs", () => {
    const added = egg("new", { ingredientId: "", userId: "", amount: 2 });
    const panel = open([added]);

    act(() => panel.result.current.setUsed(added, true));
    panel.housemate("new", { ingredientId: "i-egg", userId: "u1" });
    expect(panel.result.current.dirty).toBe(true);
  });
});
