/** Which meals and lines _Add planned meals_ starts with, how its two views share one choice, and
 * its one add with Undo. */
import { useState } from "react";
import { focusManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  keyOf,
} from "@norish/shared-react/platform/testing";
import { dateKey } from "@norish/shared/lib/helpers";

import type { MealToBuy } from "../use-meal-groceries";
import { createOutboxStore } from "../../offline/outbox-store";
import { REACHABILITY_DEADLINE_MS } from "../../offline/reachability";
import { QueueProvider } from "../../offline/react/queue-context";
import { createMemoryStorage } from "../../offline/testing/memory-storage";
import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useMealGroceries } from "../use-meal-groceries";
import { createMockGroceriesData, createMockPantryIngredient } from "./test-utils";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const connection = vi.hoisted(() => ({ isOffline: false, probeNow: vi.fn() }));

vi.mock("../../offline/react/connectivity", () => ({ useConnectivity: () => connection }));

type Food = [name: string, amount?: number | null, unit?: string | null];

const meal = (id: string, foods: Food[], over: Partial<MealToBuy> = {}): MealToBuy => ({
  id,
  servings: 4,
  state: "ready",
  foods: foods.map(([name, amount = null, unit = null], order) => ({
    id: `l-${name}`,
    lineId: `l-${name}`,
    ingredientId: `i-${name}`,
    ingredientName: name,
    amount,
    unit,
    systemUsed: "metric",
    order,
    alternativeIds: [],
  })),
  ...over,
});
const atHome = (name: string, amount: number | null = null, unit: string | null = null) =>
  createMockPantryIngredient({ id: `p-${name}`, ingredientId: `i-${name}`, name, amount, unit });

/** The signed-in reader's cache, whose queue the panel reads. */
const OWNED = { owner: () => "u1", subscribe: () => () => {} };
const ADDED = { shareIds: ["s1"], unamounted: [] };
const today = dateKey(new Date());

let plan: {
  isLoading: boolean;
  isFailed: boolean;
  retry: () => void;
  saveServings: () => Promise<boolean>;
};
let pantry: PantryIngredientDto[];
let addedBefore: string[];
let answers: Record<string, (input: unknown) => unknown>;
let sent: Array<[path: string, input: unknown]>;

async function open(
  meals: MealToBuy[],
  queryClient = createTestQueryClient(),
  outbox = createOutboxStore(createMemoryStorage().outbox),
  /** Waits until the panel shows something, given what it shows now. */
  settle = (state: () => string) => waitFor(() => expect(state()).not.toBe("loading"))
) {
  const adapter = fakePlatformAdapter();
  const onAdded = vi.fn();
  const Providers = createTestWrapper(queryClient, adapter);

  queryClient.setQueryData(keyOf("config.units"), {});
  const view = renderHook(
    (props: { meals: MealToBuy[] }) => {
      const [readyOn, noteReady] = useState<string | null>(null);

      return useMealGroceries(props.meals, {
        locale: "en",
        plan: { ...plan, readyOn, noteReady },
        onAdded,
      });
    },
    {
      wrapper: ({ children }) => (
        <Providers>
          <QueueProvider queue={{ cache: OWNED, outbox }}>{children}</QueueProvider>
        </Providers>
      ),
      initialProps: { meals },
    }
  );

  await settle(() => view.result.current.state);
  const now = () => view.result.current;
  const line = (mealId: string, name: string) => {
    const { toBuy, inPantry } = now().linesOf(mealId);

    return [...toBuy, ...inPantry].find((own) => own.food.ingredientName === name)!;
  };

  return {
    ...view,
    now,
    line,
    onAdded,
    toast: vi.mocked(adapter.toast.show),
    /** The lines ticked, as "meal/food". */
    ticked: () =>
      meals.flatMap(({ id, foods }) =>
        foods.flatMap(({ ingredientName: name }) =>
          now().isTicked(line(id, name)) ? [`${id}/${name}`] : []
        )
      ),
    /** The Pantry as another device leaves it. */
    keep: (items: PantryIngredientDto[]) =>
      act(async () => queryClient.setQueryData(keyOf("pantry.entries"), items)),
    rows: () =>
      [...now().toBuy.foods, ...now().inPantry.foods].map((row) => [
        row.name,
        row.amount,
        row.unit,
        row.ticked,
      ]),
  };
}

beforeEach(() => {
  connection.isOffline = false;
  connection.probeNow.mockClear();
  plan = { isLoading: false, isFailed: false, retry: vi.fn(), saveServings: async () => true };
  pantry = [];
  addedBefore = [];
  sent = [];
  answers = {
    "groceries.list": () => createMockGroceriesData(),
    "groceries.addedMeals": () => addedBefore,
    "groceries.create": () => ({ ids: [], added: ADDED }),
    "groceries.undoAdd": () => ({ updatedGroceries: [], deletedIds: [] }),
    "pantry.entries": () => pantry,
    "config.units": () => ({}),
    "config.ingredientWords": () => ({}),
  };
  serveTRPC(async (path, input) => {
    sent.push([path, input]);

    return answers[path]?.(input);
  });
});
afterEach(resetTRPCFake);

describe("useMealGroceries", () => {
  it("starts with every meal but those added before, and asks for those from today on", async () => {
    addedBefore = ["b"];
    const panel = await open([meal("a", [["leek", 2]]), meal("b", [["leek", 2]])]);

    expect(panel.ticked()).toEqual(["a/leek"]);
    expect([panel.now().isAdded("a"), panel.now().isAdded("b")]).toEqual([false, true]);
    expect(Object.fromEntries(panel.now().mealStates)).toEqual({ a: "all", b: "none" });
    expect(sent).toContainEqual(["groceries.addedMeals", { from: today }]);
    // By groceries has only the meals taken along.
    expect(panel.rows()).toEqual([["leek", 2, null, "all"]]);
    act(() => panel.now().toggleMeal("b"));
    expect(panel.rows()).toEqual([["leek", 4, null, "all"]]);
    expect(panel.now().toBuy.foods[0]!.mealIds).toEqual(["a", "b"]);
  });

  it("starts a food at home ticked, in full, only where the meals need more than there is", async () => {
    pantry = [
      atHome("butter", 300, "gram"),
      atHome("rice", 1, "kilogram"),
      atHome("salt"),
      atHome("milk", 1, "liter"),
      atHome("oil", 2, "pack"),
    ];
    const foods: Food[] = [
      ["butter", 200, "gram"],
      ["rice", 400, "gram"],
      ["salt", 5, "gram"],
      ["milk"],
      ["oil", 500, "milliliter"],
    ];
    const panel = await open([meal("a", foods), meal("b", foods)]);

    // 400 g butter of 300; 800 g rice of 1 kg; no amount on either side; not in one measure.
    expect(panel.ticked()).toEqual(["a/butter", "b/butter"]);
    expect(panel.now().inPantry.foods.find((row) => row.name === "butter")).toMatchObject({
      amount: 400,
      ticked: "all",
    });
    // Without the other meal there is enough.
    act(() => panel.now().toggleMeal("b"));
    expect(panel.ticked()).toEqual([]);
    expect(panel.now().mealStates.get("a")).toBe("all");
  });

  it("reads one choice in both views", async () => {
    const panel = await open([
      meal("a", [
        ["leek", 2],
        ["rice", 100, "gram"],
      ]),
      meal("b", [["leek", 3]]),
    ]);

    act(() => panel.now().toggleLines([panel.line("a", "leek")]));
    expect(panel.rows()).toEqual([
      ["leek", 3, null, "some"],
      ["rice", 100, "gram", "all"],
    ]);
    expect(panel.now().mealStates.get("a")).toBe("some");
    // A food is ticked as one, and unticked once all of it is.
    const leek = () => panel.now().toBuy.foods[0]!;

    act(() => panel.now().toggleLines(leek().lines));
    expect(leek()).toMatchObject({ amount: 5, ticked: "all" });
    expect(panel.now().mealStates.get("a")).toBe("all");
    act(() => panel.now().toggleLines(leek().lines));
    // An unticked food keeps its row and its amount.
    expect(leek()).toMatchObject({ amount: 5, ticked: "none" });
    expect(panel.now().mealStates.get("b")).toBe("none");

    act(() => panel.now().toggleMeals());
    expect(panel.ticked()).toHaveLength(3);
    act(() => panel.now().toggleMeals());
    expect(panel.ticked()).toEqual([]);
    expect(panel.now().canAdd).toBe(false);
  });

  it("unticks every meal once each has something ticked", async () => {
    const panel = await open([
      meal("a", [
        ["leek", 1],
        ["milk", 1],
      ]),
      meal("b", [["rice", 1]]),
    ]);

    act(() => panel.now().toggleLines([panel.line("a", "leek")]));
    expect(panel.now().mealStates.get("a")).toBe("some");
    act(() => panel.now().toggleMeals());
    expect(panel.ticked()).toEqual([]);
  });

  it("groups an edited line by what it says now, for its own meal", async () => {
    const panel = await open([
      meal("a", [["milk", 500, "milliliter"]]),
      meal("b", [["milk", 1, "liter"]]),
    ]);

    expect(panel.rows()).toEqual([["milk", 1.5, "liter", "all"]]);
    act(() => panel.now().edit(panel.line("a", "milk").id, "250 milliliter"));
    expect(panel.rows()).toEqual([["milk", 1.25, "liter", "all"]]);
    act(() => panel.now().edit(panel.line("a", "milk").id, "2 oat drink"));
    expect(panel.rows().map(([name]) => name)).toEqual(["milk", "oat drink"]);
    expect(panel.line("a", "milk").ingredientId).toBeNull();
  });

  it("makes no edit of a line that is gone", async () => {
    const [a, b] = [meal("a", [["leek", 2]]), meal("b", [["leek", 3]])];
    const panel = await open([a, b]);
    const gone = panel.line("a", "leek").id;

    panel.rerender({ meals: [b] });
    act(() => panel.now().edit(gone, "9 leek"));
    act(() => panel.now().editAmount(gone, "9"));
    panel.rerender({ meals: [a, b] });
    expect(panel.rows()).toEqual([["leek", 5, null, "all"]]);
  });

  it("changes no tick with an edit, nor drops an edited line as the Pantry fills", async () => {
    pantry = [atHome("butter", 300, "gram")];
    const panel = await open([
      meal("a", [["butter", 200, "gram"]]),
      meal("b", [["butter", 200, "gram"]]),
    ]);

    expect(panel.ticked()).toEqual(["a/butter", "b/butter"]);
    act(() => panel.now().edit(panel.line("a", "butter").id, "100 gram"));
    expect(panel.ticked()).toEqual(["a/butter", "b/butter"]);
    expect(panel.now().canAdd).toBe(true);
    await panel.keep([atHome("butter", 1, "kilogram")]);
    await waitFor(() => expect(panel.ticked()).toEqual(["a/butter"]));
    // An unticked line stays so, whatever it now says.
    act(() => panel.now().edit(panel.line("b", "butter").id, "2 kilogram"));
    expect(panel.ticked()).toEqual(["a/butter"]);
  });

  it("ticks nothing after Deselect all, and meals that come later after Select all", async () => {
    const [a, b] = [meal("a", [["leek", 2]]), meal("b", [["rice", 1]])];
    const later = meal("c", [["beet", 1]]);
    const panel = await open([a, { ...b, state: "loading", foods: [] }]);
    const ticked = () =>
      panel.now().toBuy.foods.flatMap((food) => (food.ticked === "all" ? food.name : []));

    act(() => panel.now().toggleMeals());
    panel.rerender({ meals: [a, b, later] });
    expect(Object.fromEntries(panel.now().mealStates)).toEqual({ a: "none", b: "none", c: "none" });
    expect(ticked()).toEqual([]);

    panel.rerender({ meals: [a, { ...b, state: "loading", foods: [] }] });
    act(() => panel.now().toggleMeals());
    panel.rerender({ meals: [a, b, later] });
    expect(ticked()).toEqual(["beet", "leek", "rice"]);
  });

  it("leaves a meal added before unticked as it comes into the days after Select all", async () => {
    addedBefore = ["b", "c"];
    const [a, b] = [meal("a", [["leek", 2]]), meal("b", [["rice", 1]])];
    const panel = await open([a, b]);

    act(() => panel.now().toggleMeals());
    expect(panel.ticked()).toEqual(["a/leek", "b/rice"]);
    panel.rerender({ meals: [a, b, meal("c", [["beet", 1]]), meal("d", [["milk", 1]])] });
    expect(Object.fromEntries(panel.now().mealStates)).toEqual({
      a: "all",
      b: "all",
      c: "none",
      d: "all",
    });
  });

  it("deselects a meal out of the days shown too", async () => {
    const [a, b] = [meal("a", [["leek", 2]]), meal("b", [["rice", 1]])];
    const panel = await open([a, b]);

    act(() => panel.now().toggleLines([panel.line("b", "rice")]));
    act(() => panel.now().toggleLines([panel.line("b", "rice")]));
    panel.rerender({ meals: [a] });
    act(() => panel.now().toggleMeals());
    panel.rerender({ meals: [a, b] });
    expect(panel.ticked()).toEqual([]);
  });

  it("keeps a line ticked by itself in By groceries once it is unticked", async () => {
    addedBefore = ["b"];
    const panel = await open([meal("a", [["leek", 2]]), meal("b", [["leek", 3]])]);
    const leek = () => panel.now().toBuy.foods[0]!;

    act(() => panel.now().toggleLines([panel.line("b", "leek")]));
    expect(leek()).toMatchObject({ amount: 5, ticked: "all" });
    act(() => panel.now().toggleLines(leek().lines));
    act(() => panel.now().toggleLines(leek().lines));
    expect(leek()).toMatchObject({ amount: 5, ticked: "all" });
  });

  it("fails, with a retry, where the meals added before can't be read again", async () => {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(keyOf("groceries.addedMeals", { from: today }), [], {
      updatedAt: Date.now() - 60_000,
    });
    answers["groceries.addedMeals"] = () => {
      throw new Error("down");
    };
    const panel = await open([meal("a", [["leek", 2]])], queryClient);

    await waitFor(() => expect(panel.now().state).toBe("failed"));
    answers["groceries.addedMeals"] = () => ["a"];
    act(() => panel.now().retry());
    await waitFor(() => expect(panel.now().isAdded("a")).toBe(true));
    expect(panel.now().state).toBe("ready");
    expect(panel.ticked()).toEqual([]);
  });

  it("keeps what the member ticked as the Pantry changes", async () => {
    const panel = await open([
      meal("a", [
        ["leek", 2],
        ["rice", 1],
        ["beet", 1],
      ]),
      meal("b", [["leek", 2]]),
    ]);

    act(() => panel.now().toggleLines([panel.line("a", "rice")]));
    act(() => panel.now().toggleLines([panel.line("a", "beet")]));
    act(() => panel.now().toggleLines([panel.line("a", "beet")]));
    act(() => panel.now().toggleMeal("b"));
    act(() => panel.now().toggleMeal("b"));
    await panel.keep([atHome("leek"), atHome("beet")]);
    // Beet and meal b were ticked by hand; a's leek only started so.
    await waitFor(() => expect(panel.ticked()).toEqual(["a/beet", "b/leek"]));
    expect(panel.now().linesOf("a").inPantry).toHaveLength(2);
    await panel.keep([]);
    await waitFor(() => expect(panel.ticked()).toEqual(["a/leek", "a/beet", "b/leek"]));
  });

  it("unticks a food said to be kept in every meal", async () => {
    const panel = await open([meal("a", [["leek", 2]]), meal("b", [["leek", 2]])]);

    act(() => panel.now().toggleLines([panel.line("b", "leek")]));
    act(() => panel.now().toggleLines([panel.line("b", "leek")]));
    expect(panel.now().canKeep(panel.line("a", "leek"))).toBe(true);
    act(() => panel.now().keep(panel.line("a", "leek")));
    await waitFor(() => expect(panel.ticked()).toEqual([]));
    expect(sent.map(([path]) => path)).toContain("pantry.addFood");
  });

  it("counts what is ticked in part, and is all once every meal has something ticked", async () => {
    pantry = [atHome("oil", 2, "liter")];
    const panel = await open([
      meal("a", [
        ["leek", 1],
        ["oil", 1, "liter"],
      ]),
      meal("b", [["rice", 1]]),
      meal("c", [["leek", 1]]),
    ]);

    act(() => panel.now().toggleMeal("b"));
    expect(panel.now().mealCount).toEqual({ selected: 2, total: 3 });
    expect(panel.now().isEveryMeal).toBe(false);
    expect(panel.now().linesOf("a").inPantryCount).toEqual({ selected: 0, total: 1 });
    act(() => panel.now().toggleLines([panel.line("b", "rice")]));
    act(() => panel.now().toggleLines([panel.line("a", "leek")]));
    act(() => panel.now().toggleLines([panel.line("a", "oil")]));
    expect(panel.now().mealCount).toEqual({ selected: 3, total: 3 });
    expect(panel.now().isEveryMeal).toBe(true);
    // A food ticked in part counts, but its section is not all ticked.
    expect(panel.now().toBuy).toMatchObject({ count: { selected: 2, total: 2 }, isAll: false });
    act(() => panel.now().toBuy.toggleAll());
    expect(panel.now().toBuy.isAll).toBe(true);
    act(() => panel.now().toBuy.toggleAll());
    expect(panel.now().toBuy.count).toEqual({ selected: 0, total: 2 });
  });

  it("shows a food's total with the decimals the list shows it with once added", async () => {
    const panel = await open([
      meal("a", [["rice", 1, "kilogram"]]),
      meal("b", [["rice", 250, "gram"]]),
      meal("c", [["leek", 1.25, "kilogram"]]),
    ]);
    const totals = () =>
      panel.now().toBuy.foods.map(({ name, amount, decimals }) => [name, amount, decimals]);

    expect(totals()).toEqual([
      ["leek", 1.25, 1],
      ["rice", 1.25, 2],
    ]);
    // One line of several is added alone.
    act(() => panel.now().toggleLines([panel.line("b", "rice")]));
    expect(totals()).toContainEqual(["rice", 1, 1]);
  });

  it("keeps a renamed line's name with an amount typed alone", async () => {
    const panel = await open([meal("a", [["milk", 1, "liter"]])]);

    act(() => panel.now().editAmount(panel.line("a", "milk").id, "2 liter"));
    expect(panel.rows()).toEqual([["milk", 2, "liter", "all"]]);
    act(() => panel.now().edit(panel.line("a", "milk").id, "1 liter oat drink"));
    act(() => panel.now().editAmount(panel.line("a", "milk").id, "3 liter"));
    expect(panel.rows()).toEqual([["oat drink", 3, "liter", "all"]]);
  });

  it("says a failure before an empty plan, and that before loading; adds only when ready", async () => {
    const some = [meal("a", [["leek", 2]])];

    plan = { ...plan, isLoading: true, isFailed: true };
    const panel = await open([]);
    const show = (meals: MealToBuy[], isLoading: boolean, isFailed: boolean) => {
      plan = { ...plan, isLoading, isFailed };
      panel.rerender({ meals });

      return [panel.now().state, panel.now().canAdd];
    };

    expect(panel.now().state).toBe("failed");
    act(() => panel.now().retry());
    expect(plan.retry).toHaveBeenCalledOnce();
    expect(sent.filter(([path]) => path === "groceries.addedMeals")).toHaveLength(1);
    expect(show(some, false, true)).toEqual(["failed", false]);
    expect(show([], false, false)).toEqual(["empty", false]);
    expect(show([], true, false)).toEqual(["loading", false]);
    expect(show([{ ...some[0]!, state: "loading" }], false, false)).toEqual(["loading", false]);
    expect(show(some, false, false)).toEqual(["ready", true]);
  });

  it("adds every ticked line for its meal, once, and takes it back with Undo", async () => {
    const panel = await open([
      meal(
        "a",
        [
          ["leek", 2],
          ["rice", 100, "gram"],
        ],
        { servings: 3 }
      ),
      meal("b", [["leek", 3]]),
    ]);

    act(() => panel.now().edit(panel.line("a", "rice").id, "150 gram"));
    act(() => panel.now().toggleLines([panel.line("b", "leek")]));
    await act(async () => {
      void panel.now().add();
      void panel.now().add();
    });
    const adds = sent.filter(([path]) => path === "groceries.create");
    const forMeal = { id: "a", servings: 3, mealServings: 3, addedBefore: false };

    expect(adds).toEqual([
      [
        "groceries.create",
        [
          expect.objectContaining({
            name: "leek",
            amount: 2,
            recipeIngredientId: "l-leek",
            lineFoodId: "i-leek",
            plannedMeal: forMeal,
          }),
          expect.objectContaining({
            name: "rice",
            amount: 150,
            unit: "gram",
            recipeIngredientId: "l-rice",
            lineFoodId: null,
            plannedMeal: forMeal,
          }),
        ],
      ],
    ]);
    expect(panel.onAdded).toHaveBeenCalledOnce();
    expect(panel.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: "groceries.plannedMeals.added" })
    );
    await act(async () => panel.toast.mock.calls[0]![0].onActionPress!());
    expect(sent).toContainEqual(["groceries.undoAdd", ADDED]);
  });

  it("keeps the choice when the add fails, and retries it as it is by then", async () => {
    answers["groceries.create"] = () => {
      throw new Error("down");
    };
    const panel = await open([
      meal("a", [
        ["leek", 2],
        ["rice", 1],
      ]),
    ]);

    await act(async () => panel.now().add());
    expect(panel.onAdded).not.toHaveBeenCalled();
    expect(panel.ticked()).toEqual(["a/leek", "a/rice"]);
    expect(panel.now().canAdd).toBe(true);
    expect(panel.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: "groceries.plannedMeals.addFailed",
        actionLabel: "common.actions.retry",
        onlyHere: true,
      })
    );

    answers["groceries.create"] = () => ({ ids: [], added: ADDED });
    act(() => panel.now().toggleLines([panel.line("a", "rice")]));
    await act(async () => panel.toast.mock.calls[0]![0].onActionPress!());
    expect(sent.findLast(([path]) => path === "groceries.create")![1]).toHaveLength(1);
    expect(panel.onAdded).toHaveBeenCalledOnce();
  });

  it("retries only what it may add by then while it is open, and what it left once closed", async () => {
    const adds = () => sent.filter(([path]) => path === "groceries.create");
    const a = meal("a", [["leek", 2]]);

    answers["groceries.create"] = () => {
      throw new Error("down");
    };
    const panel = await open([a]);

    await act(async () => panel.now().add());
    const retry = () => act(async () => panel.toast.mock.calls[0]![0].onActionPress!());

    answers["groceries.create"] = () => ({ ids: [], added: ADDED });
    act(() => panel.now().toggleMeals());
    await retry();
    act(() => panel.now().toggleMeals());
    panel.rerender({ meals: [a, meal("b", [], { state: "loading" })] });
    await retry();
    expect(adds()).toHaveLength(1);
    expect(panel.onAdded).not.toHaveBeenCalled();

    panel.unmount();
    await retry();
    expect(adds()).toHaveLength(2);
  });

  it("sends nothing with a Retry once closed with nothing ticked", async () => {
    answers["groceries.create"] = () => {
      throw new Error("down");
    };
    const panel = await open([meal("a", [["leek", 2]])]);

    await act(async () => panel.now().add());
    answers["groceries.create"] = () => ({ ids: [], added: ADDED });
    act(() => panel.now().toggleMeals());
    panel.unmount();
    await act(async () => panel.toast.mock.calls[0]![0].onActionPress!());
    expect(sent.filter(([path]) => path === "groceries.create")).toHaveLength(1);
    // Only the failure was ever said.
    expect(panel.toast).toHaveBeenCalledOnce();
  });

  it("adds nothing where a meal's servings were refused, and keeps its choice", async () => {
    const queryClient = createTestQueryClient();
    const saved = Promise.withResolvers<boolean>();
    const meals = [
      meal("a", [
        ["leek", 2],
        ["rice", 1],
      ]),
    ];

    plan.saveServings = () => saved.promise;
    const panel = await open(meals, queryClient);

    act(() => panel.now().toggleLines([panel.line("a", "rice")]));
    act(() => void panel.now().add());
    // Closed and opened again before the server says, its meal is not to add twice.
    const second = await open(meals, queryClient);

    await waitFor(() => expect(second.now().isAdded("a")).toBe(true));
    await act(async () => saved.resolve(false));
    await waitFor(() => expect(panel.now().canAdd).toBe(true));
    expect(panel.ticked()).toEqual(["a/leek"]);
    expect(second.now().isAdded("a")).toBe(false);
    expect(sent.map(([path]) => path)).not.toContain("groceries.create");
    // The save said why itself.
    expect(panel.toast).not.toHaveBeenCalled();
    expect(panel.onAdded).not.toHaveBeenCalled();

    plan.saveServings = async () => true;
    panel.rerender({ meals });
    await act(async () => panel.now().add());
    expect(sent.filter(([path]) => path === "groceries.create")).toHaveLength(1);
    expect(panel.onAdded).toHaveBeenCalledOnce();
  });

  it("adds nothing with an old Retry once another add has started since", async () => {
    const queryClient = createTestQueryClient();
    const meals = [meal("a", [["leek", 2]])];
    const adds = () => sent.filter(([path]) => path === "groceries.create");

    answers["groceries.create"] = () => {
      throw new Error("down");
    };
    const first = await open(meals, queryClient);

    await act(async () => first.now().add());
    first.unmount();
    answers["groceries.create"] = () => ({ ids: [], added: ADDED });
    const second = await open(meals, queryClient);

    await act(async () => second.now().add());
    expect(adds()).toHaveLength(2);
    await act(async () => first.toast.mock.calls[0]![0].onActionPress!());
    expect(adds()).toHaveLength(2);
  });

  it("counts an add still on its way as added, and its answer closes no panel opened since", async () => {
    const queryClient = createTestQueryClient();
    const create = Promise.withResolvers<unknown>();
    const read = Promise.withResolvers<unknown>();

    answers["groceries.create"] = () => create.promise;
    const first = await open([meal("a", [["leek", 2]])], queryClient);

    act(() => void first.now().add());
    await waitFor(() => expect(sent.some(([path]) => path === "groceries.create")).toBe(true));
    // The panel that adds keeps its choice until it closes.
    expect(first.ticked()).toEqual(["a/leek"]);
    first.unmount();
    const second = await open([meal("a", [["leek", 2]]), meal("b", [["rice", 1]])], queryClient);

    expect(second.now().isAdded("a")).toBe(true);
    expect(second.ticked()).toEqual(["b/rice"]);
    second.unmount();

    // A read that began before the add landed answers without it.
    answers["groceries.addedMeals"] = () => read.promise;
    const third = renderHook(
      () =>
        useMealGroceries([meal("a", [["leek", 2]])], {
          locale: "en",
          plan: { ...plan, readyOn: null, noteReady: () => {} },
          onAdded: () => {},
        }),
      { wrapper: createTestWrapper(queryClient, fakePlatformAdapter()) }
    );

    answers["groceries.addedMeals"] = () => ["a"];
    await act(async () => create.resolve({ ids: [], added: ADDED }));
    await act(async () => read.resolve([]));
    expect(third.result.current.isAdded("a")).toBe(true);
    expect(first.onAdded).not.toHaveBeenCalled();
    expect(second.onAdded).not.toHaveBeenCalled();
  });

  describe("with an add Queued", () => {
    const queueAdd = async () => {
      const outbox = createOutboxStore(createMemoryStorage().outbox);
      const { seq } = await outbox.enqueue({
        id: "e1",
        ownerId: "u1",
        householdId: "h1",
        path: "groceries.create",
        input: [{ name: "leek", plannedMeal: { id: "a", servings: 4, mealServings: 4 } }],
        entityId: null,
        operationId: null,
        headers: {},
      });
      const panel = await open([meal("a", [["leek", 2]])], undefined, outbox);

      await waitFor(() => expect(panel.now().isAdded("a")).toBe(true));
      expect(panel.now().canAdd).toBe(false);

      return { outbox, seq, panel };
    };

    it("counts its meal as added until it is discarded", async () => {
      const { outbox, seq, panel } = await queueAdd();

      await act(() => outbox.remove(seq));
      await waitFor(() => expect(panel.ticked()).toEqual(["a/leek"]));
    });

    it("counts its meal as added once sent, until the server says so", async () => {
      const { outbox, seq, panel } = await queueAdd();
      const read = Promise.withResolvers<unknown>();
      const reads = () => sent.filter(([path]) => path === "groceries.addedMeals").length;
      const before = reads();

      answers["groceries.addedMeals"] = () => read.promise;
      // As Replay takes out what it sent.
      await act(() => outbox.change(seq, () => null));
      await waitFor(() => expect(reads()).toBe(before + 1));
      expect([panel.now().isAdded("a"), panel.now().canAdd]).toEqual([true, false]);
      await act(async () => read.resolve(["a"]));
      expect(panel.now().isAdded("a")).toBe(true);
    });

    it("has its meal to add again once it fails", async () => {
      const { outbox, seq, panel } = await queueAdd();

      await act(() => outbox.park(seq, "deterministic"));
      await waitFor(() => expect(panel.ticked()).toEqual(["a/leek"]));
      expect(panel.now().isAdded("a")).toBe(false);
    });
  });

  it("says whether it knew of an earlier add for each meal", async () => {
    addedBefore = ["b"];
    const panel = await open([meal("a", [["leek", 2]]), meal("b", [["rice", 1]])]);

    act(() => panel.now().toggleMeal("b"));
    await act(async () => panel.now().add());
    expect(sent.find(([path]) => path === "groceries.create")![1]).toMatchObject([
      { name: "leek", plannedMeal: { id: "a", addedBefore: false } },
      { name: "rice", plannedMeal: { id: "b", addedBefore: true } },
    ]);
  });

  it("keeps a choice made Offline as the connection returns, the meals added before still unread", async () => {
    connection.isOffline = true;
    answers["groceries.addedMeals"] = () => {
      throw new Error("down");
    };
    const meals = [
      meal("a", [
        ["leek", 2],
        ["rice", 1],
      ]),
    ];
    const panel = await open(meals);

    await waitFor(() => expect(sent.map(([path]) => path)).toContain("groceries.addedMeals"));
    act(() => panel.now().toggleLines([panel.line("a", "leek")]));
    act(() => panel.now().edit(panel.line("a", "rice").id, "3 brown rice"));
    connection.isOffline = false;
    panel.rerender({ meals });
    expect([panel.now().state, panel.now().wasReady]).toEqual(["ready", true]);
    expect(panel.rows()).toEqual([
      ["brown rice", 3, null, "all"],
      ["leek", 2, null, "none"],
    ]);
  });

  it.each<[string, () => unknown, string]>([
    ["fail", () => Promise.reject(new Error("down")), "failed"],
    ["are still asked for", () => new Promise(() => {}), "loading"],
  ])(
    "takes nothing Offline as enough before it was ready: the meals added before %s once back",
    async (_what, answer, state) => {
      connection.isOffline = true;
      plan.isFailed = true;
      answers["groceries.addedMeals"] = answer;
      const panel = await open([]);

      expect([panel.now().state, panel.now().wasReady]).toEqual(["failed", false]);
      await act(async () => {});
      connection.isOffline = false;
      plan = { ...plan, isFailed: false };
      panel.rerender({ meals: [meal("a", [["leek", 2]])] });
      await waitFor(() => expect(panel.now().state).toBe(state));
      expect(panel.now().wasReady).toBe(false);
    }
  );

  describe("while Offline", () => {
    beforeEach(() => {
      connection.isOffline = true;
    });

    it("says nothing and stays open until the add is stored, then has no Undo", async () => {
      const stored = Promise.withResolvers<unknown>();

      answers["groceries.create"] = () => stored.promise;
      const panel = await open([meal("a", [["leek", 2]]), meal("b", [], { state: "unreadable" })]);

      expect(panel.now().canAdd).toBe(true);
      act(() => void panel.now().add());
      await waitFor(() => expect(sent.map(([path]) => path)).toContain("groceries.create"));
      expect([panel.toast.mock.calls, panel.onAdded.mock.calls]).toEqual([[], []]);
      await act(async () => stored.reject(new TypeError("Failed to fetch")));
      expect(panel.onAdded).toHaveBeenCalledOnce();
      expect(panel.toast).toHaveBeenCalledExactlyOnceWith({
        severity: "success",
        title: "groceries.plannedMeals.added",
      });
    });

    it("never says it added what it could not keep, and offers Undo for a Retry answered live", async () => {
      answers["groceries.create"] = () => {
        throw new Error("no storage");
      };
      const panel = await open([meal("a", [["leek", 2]])]);

      await act(async () => panel.now().add());
      expect(panel.onAdded).not.toHaveBeenCalled();
      expect(panel.toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ title: "groceries.plannedMeals.addFailed" })
      );

      const answer = Promise.withResolvers<unknown>();

      answers["groceries.create"] = () => answer.promise;
      await act(async () => panel.toast.mock.calls[0]![0].onActionPress!());
      expect(panel.toast).toHaveBeenCalledOnce();
      await act(async () => answer.resolve({ ids: [], added: ADDED }));
      expect(panel.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: "groceries.plannedMeals.added",
          actionLabel: "groceries.pantry.undo",
        })
      );
    });

    it("waits for no Pantry read that hangs, and ticks nothing by itself without one", async () => {
      answers["pantry.entries"] = () => new Promise(() => {});
      const panel = await open([meal("a", [["leek", 2]])]);

      expect([panel.now().state, panel.now().pantryUnavailable]).toEqual(["ready", true]);
      expect(panel.ticked()).toEqual([]);
    });
  });

  describe("with a read that hangs while Live", () => {
    afterEach(() => vi.useRealTimers());

    /** Opens the panel, which waits until the deadline and no longer. */
    const openAtDeadline = (
      queryClient = createTestQueryClient(),
      meals = [meal("a", [["leek", 2]])]
    ) => {
      vi.useFakeTimers();

      return open(meals, queryClient, undefined, async (state) => {
        await act(() => vi.advanceTimersByTimeAsync(REACHABILITY_DEADLINE_MS - 100));
        expect(state()).toBe("loading");
        await act(() => vi.advanceTimersByTimeAsync(100));
      });
    };

    it("ticks nothing by itself without the Pantry", async () => {
      answers["pantry.entries"] = () => new Promise(() => {});
      const panel = await openAtDeadline();

      expect([panel.now().state, panel.now().pantryUnavailable]).toEqual(["ready", true]);
      expect(panel.ticked()).toEqual([]);
    });

    it.each<[string, PantryIngredientDto[]]>([
      ["empty", []],
      ["with butter at home", [atHome("butter", 300, "gram")]],
    ])("stays without a Pantry that comes late, %s, until opened again", async (_what, items) => {
      const late = Promise.withResolvers<unknown>();

      answers["pantry.entries"] = () => late.promise;
      const queryClient = createTestQueryClient();
      const [a, b] = [
        meal("a", [["butter", 200, "gram"], ["rice"]]),
        meal("b", [["butter", 200, "gram"]]),
      ];
      const panel = await openAtDeadline(queryClient, [a, b]);

      act(() => panel.now().toggleLines([panel.line("a", "rice")]));
      const shown = () => [
        panel.rows(),
        panel.ticked(),
        [...panel.now().mealStates],
        panel.now().pantryUnavailable,
        panel.now().linesOf("a").inPantry,
      ];
      const before = shown();

      expect(panel.ticked()).toEqual(["a/rice"]);
      late.resolve(items);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(queryClient.getQueryData(keyOf("pantry.entries"))).toEqual(items);
      expect(shown()).toEqual(before);
      panel.unmount();

      vi.useRealTimers();
      const again = await open([a, b], queryClient);

      expect(again.now().pantryUnavailable).toBe(false);
      expect(again.ticked()).toEqual(["a/butter", "a/rice", "b/butter"]);
    });

    it("waits for a Pantry read paused as the app is hidden, and does without it in time", async () => {
      const queryClient = createTestQueryClient();

      queryClient.setDefaultOptions({ queries: { retry: 1, retryDelay: 100 } });
      answers["pantry.entries"] = () => {
        throw new Error("down");
      };
      focusManager.setFocused(false);
      try {
        const panel = await openAtDeadline(queryClient);

        expect(queryClient.getQueryState(keyOf("pantry.entries"))!.fetchStatus).toBe("paused");
        expect([panel.now().state, panel.now().pantryUnavailable]).toEqual(["ready", true]);
        expect(panel.ticked()).toEqual([]);
      } finally {
        focusManager.setFocused(undefined);
      }
    });

    it("goes by the meals held as added before, also once their read ends in an error", async () => {
      const hanging = Promise.withResolvers<unknown>();
      const queryClient = createTestQueryClient();

      queryClient.setQueryData(keyOf("groceries.addedMeals", { from: today }), ["a"], {
        updatedAt: 1,
      });
      answers["groceries.addedMeals"] = () => hanging.promise;
      const panel = await openAtDeadline(queryClient);

      expect([panel.now().state, panel.now().isAdded("a")]).toEqual(["ready", true]);
      act(() => panel.now().toggleLines([panel.line("a", "leek")]));
      hanging.reject(new Error("504"));
      await act(() => vi.advanceTimersByTimeAsync(REACHABILITY_DEADLINE_MS));
      expect(panel.now().state).toBe("ready");
      expect(panel.now().canAdd).toBe(true);
    });

    it("fails with a Retry that asks anew where none are held", async () => {
      answers["groceries.addedMeals"] = () => new Promise(() => {});
      const panel = await openAtDeadline();

      expect([panel.now().state, panel.now().wasReady]).toEqual(["failed", false]);
      answers["groceries.addedMeals"] = () => ["a"];
      act(() => panel.now().retry());
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect([panel.now().state, panel.now().isAdded("a")]).toEqual(["ready", true]);
    });
  });

  it("offers no Undo where the server left every line out", async () => {
    answers["groceries.create"] = () => ({ ids: [], added: { shareIds: [], unamounted: [] } });
    const panel = await open([meal("a", [["leek", 2]])]);

    await act(async () => panel.now().add());
    expect(panel.onAdded).toHaveBeenCalledOnce();
    expect(panel.toast).toHaveBeenCalledExactlyOnceWith({
      severity: "success",
      title: "groceries.plannedMeals.added",
    });
  });

  it("asks for a probe as it starts waiting, and again only as it waits anew", async () => {
    const loading = meal("b", [], { state: "loading" });
    const panel = await open([meal("a", [["leek", 2]])]);

    // The meals added before are always read again.
    expect(connection.probeNow).toHaveBeenCalledOnce();
    panel.rerender({ meals: [meal("a", [["leek", 2]]), loading] });
    panel.rerender({ meals: [meal("a", [["leek", 3]]), loading] });
    expect(connection.probeNow).toHaveBeenCalledTimes(2);
  });

  it("ticks all of a meal, or of every meal, by hand while the Pantry can't be read", async () => {
    answers["pantry.entries"] = () => {
      throw new Error("down");
    };
    const foods: Food[] = [["leek", 2], ["rice"]];
    const panel = await open([meal("a", foods), meal("b", [["beet"]])]);

    await waitFor(() => expect(panel.now().pantryUnavailable).toBe(true));
    act(() => panel.now().toggleMeal("a"));
    expect(panel.ticked()).toEqual(["a/leek", "a/rice"]);
    expect(panel.now().mealStates.get("a")).toBe("all");
    act(() => panel.now().toggleLines([panel.line("a", "rice")]));
    expect(panel.now().mealStates.get("a")).toBe("some");
    act(() => panel.now().toggleMeal("a"));
    act(() => panel.now().toggleMeal("a"));
    expect(panel.ticked()).toEqual([]);

    act(() => panel.now().toggleMeals());
    expect(panel.ticked()).toEqual(["a/leek", "a/rice", "b/beet"]);
    expect(panel.now().canAdd).toBe(true);
    act(() => panel.now().toggleMeals());
    expect(panel.ticked()).toEqual([]);
  });

  it("ticks nothing by itself while the Pantry can't be read", async () => {
    answers["pantry.entries"] = () => {
      throw new Error("down");
    };
    const panel = await open([meal("a", [["leek", 2]])]);

    await waitFor(() => expect(panel.now().pantryUnavailable).toBe(true));
    expect(panel.ticked()).toEqual([]);
    expect(panel.now().mealStates.get("a")).toBe("none");
    act(() => panel.now().toggleLines([panel.line("a", "leek")]));
    expect(panel.now().canAdd).toBe(true);
  });

  it("leaves out a meal that can't be read, and waits for one still loading", async () => {
    const unread = { state: "unreadable" as const };
    const panel = await open([meal("a", [["leek", 2]]), meal("b", [], unread)]);

    expect([...panel.now().mealStates.keys()]).toEqual(["a"]);
    expect(panel.now().canAdd).toBe(true);
    panel.rerender({ meals: [meal("a", [["leek", 2]]), meal("b", [], { state: "loading" })] });
    expect(panel.now().canAdd).toBe(false);
    await act(async () => panel.now().add());
    expect(sent.map(([path]) => path)).not.toContain("groceries.create");
    expect(panel.now().state).toBe("ready");
  });
});
