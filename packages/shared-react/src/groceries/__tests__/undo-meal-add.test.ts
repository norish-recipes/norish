/** An Undo of an add for Planned Meals shows at once, and comes back where the server refuses it. */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  keyOf,
} from "@norish/shared-react/platform/testing";

import type { GroceriesData } from "../types";
import { answerCall, failCall, resetTRPCFake, sentCall } from "../../trpc/testing";
import { useGroceriesMutations } from "../use-groceries-mutations";
import { createMockGroceriesData, createMockGrocery } from "./test-utils";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const LIST = keyOf("groceries.list");
const UNDO = "groceries.undoAdd";
const ADDED = { shareIds: ["s1", "s2"], unamounted: [] as string[] };
const plannedMeal = { id: "m1", servings: 4, mealServings: 4 };

let queryClient: ReturnType<typeof createTestQueryClient>;

beforeEach(() => {
  queryClient = createTestQueryClient();
  queryClient.setQueryData(keyOf("config.units"), {});
});
afterEach(resetTRPCFake);

const listed = () =>
  queryClient.getQueryData<GroceriesData>(LIST)!.groceries.map((g) => [g.name, g.amount]);

/** Adds 2 leeks as a line of their own and 3 more beets to the line of `beets` there was. */
async function added(beets: number | null = 1, unamounted: string[] = []) {
  const beet = createMockGrocery({ id: "beet", name: "beet", amount: beets, version: 1 });

  queryClient.setQueryData(LIST, createMockGroceriesData([beet]));
  const { result } = renderHook(() => useGroceriesMutations(), {
    wrapper: createTestWrapper(queryClient),
  });
  const add = act(() =>
    result.current.addForMeals([
      { name: "leek", amount: 2, unit: null, plannedMeal },
      { name: "beet", amount: 3, unit: null, plannedMeal },
    ])
  );
  const { input } = await sentCall("groceries.create");
  const leekId = (input as GroceryDto[])[0]!.id;

  await answerCall("groceries.create", {
    ids: [leekId, "beet"],
    createdGroceries: [createMockGrocery({ id: leekId, name: "leek", amount: 2 })],
    updatedGroceries: [{ ...beet, amount: (beets ?? 1) + 3, version: 2 }],
    added: { ...ADDED, unamounted },
    put: [
      { id: leekId, amount: 2 },
      { id: "beet", amount: 3 },
    ],
  });
  const done = (await add)!;

  return { result, leekId, undo: () => act(() => result.current.undoMealAdd(done)) };
}

describe("undoing an add for planned meals", () => {
  it("takes back at once what one line got where the server left the other out", async () => {
    const beet = createMockGrocery({ id: "beet", name: "beet", amount: 1, version: 1 });

    queryClient.setQueryData(LIST, createMockGroceriesData([beet]));
    const { result } = renderHook(() => useGroceriesMutations(), {
      wrapper: createTestWrapper(queryClient),
    });
    const add = act(() =>
      result.current.addForMeals([
        { name: "leek", amount: 2, unit: null, plannedMeal },
        { name: "beet", amount: 3, unit: null, plannedMeal },
      ])
    );

    await answerCall("groceries.create", {
      ids: ["beet"],
      createdGroceries: [],
      updatedGroceries: [{ ...beet, amount: 4, version: 2 }],
      added: { shareIds: ["s1"], unamounted: [] },
      put: [{ id: "beet", amount: 3 }],
    });
    const done = (await add)!;

    expect(listed()).toEqual([["beet", 4]]);
    act(() => result.current.undoMealAdd(done));
    await sentCall(UNDO);
    expect(listed()).toEqual([["beet", 1]]);
  });

  it("takes the lines off before the server answers, and what it put on others", async () => {
    const { leekId, undo } = await added();

    expect(listed()).toEqual([
      ["leek", 2],
      ["beet", 4],
    ]);
    undo();
    await sentCall(UNDO);
    expect(listed()).toEqual([["beet", 1]]);
    await answerCall(UNDO, {
      deletedIds: [leekId],
      updatedGroceries: [createMockGrocery({ id: "beet", name: "beet", amount: 1, version: 3 })],
    });
    expect(listed()).toEqual([["beet", 1]]);
  });

  it("leaves a line that said no amount without one", async () => {
    const { undo } = await added(null, ["beet"]);

    undo();
    await sentCall(UNDO);
    expect(listed()).toEqual([["beet", null]]);
  });

  it("puts them back where the undo is refused", async () => {
    const { undo } = await added();

    undo();
    await failCall(UNDO);
    expect(listed()).toEqual([
      ["leek", 2],
      ["beet", 4],
    ]);
  });

  it("leaves a line ticked since, and shows what the server kept", async () => {
    const { result, leekId, undo } = await added();

    act(() => result.current.toggleGroceries([leekId], true));
    await answerCall("groceries.toggle", { success: true, stale: false });
    undo();
    await sentCall(UNDO);
    expect(listed()).toEqual([
      ["leek", 2],
      ["beet", 1],
    ]);
    // Another member raised it meanwhile: the answer says by how much it stays.
    await answerCall(UNDO, {
      deletedIds: [],
      updatedGroceries: [createMockGrocery({ id: "beet", name: "beet", amount: 5, version: 9 })],
    });
    expect(listed()).toEqual([
      ["leek", 2],
      ["beet", 5],
    ]);
  });
});
