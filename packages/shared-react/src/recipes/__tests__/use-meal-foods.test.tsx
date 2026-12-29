/** The foods to buy of several meals at once: each at its servings, linked recipes' included. */
import { focusManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  keyOf,
} from "@norish/shared-react/platform/testing";

import { REACHABILITY_DEADLINE_MS } from "../../offline/reachability";
import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useMealFoods } from "../use-meal-foods";

const hidden = vi.hoisted(() => new Set<string>());
const connection = vi.hoisted(() => ({ isOffline: false }));

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());
vi.mock("../../offline/react/connectivity", () => ({ useConnectivity: () => connection }));
vi.mock("../../reader/use-permissions", () => ({
  useRights: () => ({ outOfView: ({ id }: { id: string }) => hidden.has(id) }),
}));

const line = (id: string, name: string, over: object = {}) => ({
  id,
  ingredientId: `i-${name}`,
  ingredientName: name,
  amount: "2",
  unit: null,
  systemUsed: "metric",
  order: 0,
  ...over,
});
const recipe = (id: string, recipeIngredients: object[]) => ({
  id,
  version: 1,
  servings: 4,
  systemUsed: "metric",
  recipeIngredients,
});

let recipes: Record<string, ReturnType<typeof recipe>>;
let asked: string[];

beforeEach(() => {
  hidden.clear();
  connection.isOffline = false;
  asked = [];
  recipes = {
    stew: recipe("stew", [
      line("1", "leek", { amountMax: 3 }),
      line("2", "leek", { systemUsed: "us" }),
      line("3", "salt and pepper", {
        amount: null,
        joined: "together",
        foods: [
          { ingredientId: "i-salt", name: "salt" },
          { ingredientId: "i-pepper", name: "pepper" },
        ],
      }),
      line("4", "[Stock](id:00000000-0000-4000-8000-000000000001)", { ingredientId: null }),
    ]),
    "00000000-0000-4000-8000-000000000001": recipe("stock", [line("5", "bone")]),
    other: recipe("other", [line("6", "rice")]),
  };
  serveTRPC(async (path, input) => {
    asked.push(path);
    if (path === "recipes.lineReadings") return {};
    const found = recipes[(input as { id: string }).id];

    if (!found) throw new Error("gone");

    return found;
  });
});
afterEach(resetTRPCFake);

const read = (meals: Array<{ recipeId: string | null; servings: number }>) =>
  renderHook(() => useMealFoods(meals, false), {
    wrapper: createTestWrapper(createTestQueryClient()),
  }).result;
const foodsOf = ({ foods }: ReturnType<typeof useMealFoods>[number]) =>
  foods.map((food) => [food.id, food.ingredientName, food.amount]);

describe("useMealFoods", () => {
  it("reads each meal at its own servings, and a recipe planned twice once", async () => {
    const result = read([
      { recipeId: "stew", servings: 8 },
      { recipeId: "other", servings: 4 },
      { recipeId: "stew", servings: 4 },
    ]);

    expect(result.current.map(({ state }) => state)).toEqual(["loading", "loading", "loading"]);
    await waitFor(() =>
      expect(result.current.map(({ state }) => state)).toEqual(["ready", "ready", "ready"])
    );
    expect(foodsOf(result.current[0]!)).toEqual([
      ["1", "leek", 6],
      ["3", "salt", null],
      ["3:1", "pepper", null],
      ["5", "bone", 4],
    ]);
    expect(foodsOf(result.current[2]!)[0]).toEqual(["1", "leek", 3]);
    expect(asked.filter((path) => path === "recipes.get")).toHaveLength(3);
  });

  it("tells a meal whose recipe can't be read apart, and still reads the others", async () => {
    hidden.add("other");
    const result = read([
      { recipeId: null, servings: 4 },
      { recipeId: "missing", servings: 4 },
      { recipeId: "other", servings: 4 },
      { recipeId: "stew", servings: 4 },
    ]);

    await waitFor(() =>
      expect(result.current.map(({ state }) => state)).toEqual([
        "unreadable",
        "unreadable",
        "unreadable",
        "ready",
      ])
    );
  });

  it("waits for no read that hangs while Offline: a recipe not held can't be read, one held can", async () => {
    connection.isOffline = true;
    serveTRPC(() => new Promise(() => {}));
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(keyOf("recipes.get", { id: "other" }), recipes.other);
    const { result } = renderHook(
      () =>
        useMealFoods([
          { recipeId: "other", servings: 8 },
          { recipeId: "stew", servings: 4 },
        ]),
      { wrapper: createTestWrapper(queryClient) }
    );

    expect(result.current.map(({ state }) => state)).toEqual(["ready", "unreadable"]);
    // The held recipe's lines are as stored: how they read was never answered.
    expect(foodsOf(result.current[0]!)).toEqual([["6", "rice", 4]]);
  });

  it("reads a meal whose linked recipe is gone without it, and none whose linked recipe failed", async () => {
    const stock = "00000000-0000-4000-8000-000000000001";
    const failWith = (error: Error) =>
      serveTRPC(async (path, input) => {
        if (path === "recipes.lineReadings") return {};
        const { id } = input as { id: string };

        if (id === stock) throw error;

        return recipes[id];
      });

    failWith(
      TRPCClientError.from({
        error: { message: "gone", code: -32004, data: { code: "NOT_FOUND", httpStatus: 404 } },
      })
    );
    const gone = read([{ recipeId: "stew", servings: 4 }]);

    await waitFor(() => expect(gone.current[0]!.state).toBe("ready"));
    failWith(new Error("down"));
    const failed = read([{ recipeId: "stew", servings: 4 }]);

    await waitFor(() => expect(failed.current[0]!.state).toBe("unreadable"));
  });

  it("uses a recipe held whose read fails", async () => {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(keyOf("recipes.get", { id: "other" }), recipes.other, {
      updatedAt: 1,
    });
    serveTRPC(async () => {
      throw new Error("down");
    });
    const { result } = renderHook(() => useMealFoods([{ recipeId: "other", servings: 4 }], false), {
      wrapper: createTestWrapper(queryClient),
    });

    await waitFor(() => expect(result.current[0]!.state).toBe("ready"));
    expect(foodsOf(result.current[0]!)).toEqual([["6", "rice", 2]]);
    expect(queryClient.getQueryState(keyOf("recipes.get", { id: "other" }))!.status).toBe("error");
  });

  describe("with a read that hangs while Live", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      focusManager.setFocused(undefined);
      vi.useRealTimers();
    });

    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const statesOf = (meals: ReturnType<typeof useMealFoods>) => meals.map(({ state }) => state);

    it("waits no longer than the deadline, and stays as shown whatever comes late", async () => {
      const late: Array<() => void> = [];
      let hangs = true;
      const stock = "00000000-0000-4000-8000-000000000001";

      serveTRPC((path, input) => {
        const { id } = input as { id: string };
        const isLate = path === "recipes.lineReadings" || id === "other" || id === stock;
        // The soup alone has its recipe in time, and how its lines read not.
        const answer =
          path === "recipes.lineReadings"
            ? {
                1: {
                  joined: "together",
                  foods: [
                    { ingredientId: "i-leek", name: "leek" },
                    { ingredientId: "i-onion", name: "onion" },
                  ],
                },
              }
            : recipes[id];

        return isLate && hangs
          ? new Promise((resolve) => late.push(() => resolve(answer)))
          : Promise.resolve(answer);
      });
      const queryClient = createTestQueryClient();
      const meals = [
        { recipeId: "soup", servings: 4 },
        { recipeId: "other", servings: 4 },
        { recipeId: "stew", servings: 4 },
      ];

      recipes.soup = recipe("soup", [line("1", "leek", { amountMax: 3 })]);
      const open = () =>
        renderHook((props) => useMealFoods(props, true), {
          initialProps: meals,
          wrapper: createTestWrapper(queryClient),
        });
      const { result, rerender, unmount } = open();

      await wait(REACHABILITY_DEADLINE_MS - 100);
      expect(statesOf(result.current)).toEqual(["loading", "loading", "loading"]);
      await wait(200);
      const states = ["ready", "unreadable", "unreadable"];

      expect(statesOf(result.current)).toEqual(states);
      const shown = foodsOf(result.current[0]!);

      expect(shown.map(([, name]) => name)).toEqual(["leek"]);
      late.forEach((answer) => answer());
      await wait(0);
      expect(statesOf(result.current)).toEqual(states);
      expect(foodsOf(result.current[0]!)).toEqual(shown);
      // The servings changed here still count.
      rerender([{ recipeId: "soup", servings: 8 }, ...meals.slice(1)]);
      expect(foodsOf(result.current[0]!)[0]).toEqual(["1", "leek", 6]);
      unmount();
      // Opened again, it has them.
      hangs = false;
      const again = open().result;

      await wait(0);
      expect(statesOf(again.current)).toEqual(["ready", "ready", "ready"]);
      expect(foodsOf(again.current[2]!).map(([, name]) => name)).toEqual([
        "leek",
        "onion",
        "salt",
        "pepper",
        "bone",
      ]);
    });

    it("takes a late answer until the panel was ready, and stays as it is from then on", async () => {
      const late = Promise.withResolvers<unknown>();
      const linesRead = Promise.withResolvers<unknown>();

      serveTRPC((path) => (path === "recipes.lineReadings" ? linesRead.promise : late.promise));
      const { result, rerender } = renderHook(
        (props) => useMealFoods([{ recipeId: "other", servings: 4 }], props.wasReady),
        {
          initialProps: { wasReady: false },
          wrapper: createTestWrapper(createTestQueryClient()),
        }
      );

      await wait(REACHABILITY_DEADLINE_MS);
      expect(statesOf(result.current)).toEqual(["unreadable"]);
      late.resolve(recipes.other);
      linesRead.resolve({});
      await wait(1);
      expect(statesOf(result.current)).toEqual(["ready"]);
      rerender({ wasReady: true });
      expect(statesOf(result.current)).toEqual(["ready"]);
    });

    it("times each read by itself, however long they take together", async () => {
      const after = (ms: number, answer: unknown) =>
        new Promise((resolve) => setTimeout(() => resolve(answer), ms));

      serveTRPC((path, input) => {
        const { id } = input as { id: string };

        return path === "recipes.lineReadings"
          ? after(REACHABILITY_DEADLINE_MS / 2, {
              6: {
                joined: "together",
                foods: [
                  { ingredientId: "i-rice", name: "rice" },
                  { ingredientId: "i-peas", name: "peas" },
                ],
              },
            })
          : after(REACHABILITY_DEADLINE_MS * (id === "other" ? 0.6 : 0.8), recipes[id]);
      });
      recipes.plain = recipe("plain", [line("7", "beet")]);
      const result = read([
        { recipeId: "other", servings: 4 },
        { recipeId: "plain", servings: 4 },
      ]);

      await wait(REACHABILITY_DEADLINE_MS + 50);
      expect(statesOf(result.current)).toEqual(["loading", "loading"]);
      await wait(REACHABILITY_DEADLINE_MS / 2);
      expect(statesOf(result.current)).toEqual(["ready", "ready"]);
      expect(foodsOf(result.current[0]!).map(([, name]) => name)).toEqual(["rice", "peas"]);
    });

    it("waits for a read paused as the app is hidden, until its deadline", async () => {
      let failing = true;

      serveTRPC(async (path, input) => {
        if (path === "recipes.lineReadings") return {};
        if (failing) throw new Error("down");

        return recipes[(input as { id: string }).id];
      });
      const open = () => {
        const queryClient = createTestQueryClient();

        queryClient.setDefaultOptions({ queries: { retry: 1, retryDelay: 100 } });

        return renderHook(() => useMealFoods([{ recipeId: "other", servings: 4 }], false), {
          wrapper: createTestWrapper(queryClient),
        }).result;
      };

      focusManager.setFocused(false);
      const [back, away] = [open(), open()];

      await wait(1000);
      expect([back.current[0]!.state, away.current[0]!.state]).toEqual(["loading", "loading"]);
      failing = false;
      await act(async () => focusManager.setFocused(true));
      await wait(100);
      expect(back.current[0]!.state).toBe("ready");
      failing = true;
      focusManager.setFocused(false);
      const late = open();

      await wait(REACHABILITY_DEADLINE_MS);
      expect(late.current[0]!.state).toBe("unreadable");
    });

    it("gives a meal that comes later as long to be read", async () => {
      const late = Promise.withResolvers<unknown>();

      serveTRPC((path, input) =>
        path === "recipes.lineReadings"
          ? Promise.resolve({})
          : (input as { id: string }).id === "stew"
            ? new Promise(() => {})
            : late.promise
      );
      const { result, rerender } = renderHook((props) => useMealFoods(props, false), {
        initialProps: [{ recipeId: "stew", servings: 4 }],
        wrapper: createTestWrapper(createTestQueryClient()),
      });

      await wait(REACHABILITY_DEADLINE_MS - 100);
      rerender([
        { recipeId: "stew", servings: 4 },
        { recipeId: "other", servings: 4 },
      ]);
      await wait(200);
      expect(statesOf(result.current)).toEqual(["unreadable", "loading"]);
      late.resolve(recipes.other);
      // Its line readings are asked for only then.
      await wait(1);
      expect(statesOf(result.current)).toEqual(["unreadable", "ready"]);
    });
  });
});
