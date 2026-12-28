/** Which meals and lines _Add planned meals_ starts with, how its two views share one choice, and
 * its one add with Undo. */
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
import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useMealGroceries } from "../use-meal-groceries";
import { createMockGroceriesData, createMockPantryIngredient } from "./test-utils";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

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

const ADDED = { shareIds: ["s1"], unamounted: [] };
const today = dateKey(new Date());

let pantry: PantryIngredientDto[];
let addedBefore: string[];
let answers: Record<string, (input: unknown) => unknown>;
let sent: Array<[path: string, input: unknown]>;

async function open(meals: MealToBuy[], queryClient = createTestQueryClient()) {
  const adapter = fakePlatformAdapter();
  const saveServings = vi.fn(async () => true);
  const onAdded = vi.fn();

  queryClient.setQueryData(keyOf("config.units"), {});
  const view = renderHook(
    (props: { meals: MealToBuy[] }) =>
      useMealGroceries(props.meals, { locale: "en", saveServings, onAdded }),
    { wrapper: createTestWrapper(queryClient, adapter), initialProps: { meals } }
  );

  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  const now = () => view.result.current;
  const line = (mealId: string, name: string) => {
    const { toBuy, inPantry } = now().linesOf(mealId);

    return [...toBuy, ...inPantry].find((own) => own.food.ingredientName === name)!;
  };

  return {
    ...view,
    now,
    line,
    saveServings,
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
      [...now().foods.toBuy, ...now().foods.inPantry].map((row) => [
        row.name,
        row.amount,
        row.unit,
        row.ticked,
      ]),
  };
}

beforeEach(() => {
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
    expect(panel.now().foods.inPantry.find((row) => row.name === "butter")).toMatchObject({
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
    const leek = () => panel.now().foods.toBuy[0]!;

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
    act(() => panel.now().edit(panel.line("a", "milk"), "250 milliliter"));
    expect(panel.rows()).toEqual([["milk", 1.25, "liter", "all"]]);
    act(() => panel.now().edit(panel.line("a", "milk"), "2 oat drink"));
    expect(panel.rows().map(([name]) => name)).toEqual(["milk", "oat drink"]);
    expect(panel.line("a", "milk").ingredientId).toBeNull();
  });

  it("changes no tick with an edit, nor drops an edited line as the Pantry fills", async () => {
    pantry = [atHome("butter", 300, "gram")];
    const panel = await open([
      meal("a", [["butter", 200, "gram"]]),
      meal("b", [["butter", 200, "gram"]]),
    ]);

    expect(panel.ticked()).toEqual(["a/butter", "b/butter"]);
    act(() => panel.now().edit(panel.line("a", "butter"), "100 gram"));
    expect(panel.ticked()).toEqual(["a/butter", "b/butter"]);
    expect(panel.now().canAdd).toBe(true);
    await panel.keep([atHome("butter", 1, "kilogram")]);
    await waitFor(() => expect(panel.ticked()).toEqual(["a/butter"]));
    // An unticked line stays so, whatever it now says.
    act(() => panel.now().edit(panel.line("b", "butter"), "2 kilogram"));
    expect(panel.ticked()).toEqual(["a/butter"]);
  });

  it("ticks nothing after Deselect all, and meals that come later after Select all", async () => {
    const [a, b] = [meal("a", [["leek", 2]]), meal("b", [["rice", 1]])];
    const later = meal("c", [["beet", 1]]);
    const panel = await open([a, { ...b, state: "loading", foods: [] }]);
    const ticked = () =>
      panel.now().foods.toBuy.flatMap((food) => (food.ticked === "all" ? food.name : []));

    act(() => panel.now().toggleMeals());
    panel.rerender({ meals: [a, b, later] });
    expect(Object.fromEntries(panel.now().mealStates)).toEqual({ a: "none", b: "none", c: "none" });
    expect(ticked()).toEqual([]);

    panel.rerender({ meals: [a, { ...b, state: "loading", foods: [] }] });
    act(() => panel.now().toggleMeals());
    panel.rerender({ meals: [a, b, later] });
    expect(ticked()).toEqual(["beet", "leek", "rice"]);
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
    const leek = () => panel.now().foods.toBuy[0]!;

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

    await waitFor(() => expect(panel.now().isFailed).toBe(true));
    answers["groceries.addedMeals"] = () => ["a"];
    act(() => panel.now().retry());
    await waitFor(() => expect(panel.now().isAdded("a")).toBe(true));
    expect(panel.now().isFailed).toBe(false);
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

    act(() => panel.now().edit(panel.line("a", "rice"), "150 gram"));
    act(() => panel.now().toggleLines([panel.line("b", "leek")]));
    await act(async () => {
      void panel.now().add();
      void panel.now().add();
    });
    const adds = sent.filter(([path]) => path === "groceries.create");
    const forMeal = { id: "a", servings: 3, mealServings: 3 };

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
    expect(panel.saveServings).toHaveBeenCalledOnce();
    expect(panel.onAdded).toHaveBeenCalledOnce();
    expect(panel.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: "groceries.plannedMeals.added" })
    );
    await act(async () => panel.toast.mock.calls[0]![0].onActionPress!());
    expect(sent.at(-1)).toEqual(["groceries.undoAdd", ADDED]);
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
      })
    );

    answers["groceries.create"] = () => ({ ids: [], added: ADDED });
    act(() => panel.now().toggleLines([panel.line("a", "rice")]));
    await act(async () => panel.toast.mock.calls[0]![0].onActionPress!());
    expect(sent.findLast(([path]) => path === "groceries.create")![1]).toHaveLength(1);
    expect(panel.onAdded).toHaveBeenCalledOnce();
  });

  it("adds nothing when a meal's changed servings were not saved", async () => {
    const panel = await open([meal("a", [["leek", 2]])]);

    panel.saveServings.mockResolvedValue(false);
    await act(async () => panel.now().add());
    expect(sent.some(([path]) => path === "groceries.create")).toBe(false);
    expect(panel.now().canAdd).toBe(true);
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
    expect(panel.now().isLoading).toBe(false);
  });
});
