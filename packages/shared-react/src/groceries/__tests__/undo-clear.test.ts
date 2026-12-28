/** A clear offers Undo, which shows the lines again at once, and takes what the server says of them. */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  keyOf,
} from "@norish/shared-react/platform/testing";

import type { GroceriesData } from "../types";
import { answerCall, failCall, resetTRPCFake, sentCall } from "../../trpc/testing";
import { removeGone, useGroceriesMutations } from "../use-groceries-mutations";
import { createMockGroceriesData, createMockGrocery } from "./test-utils";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const LIST = keyOf("groceries.list");
const CLEAR = "groceries.clear";
const UNDO = "groceries.undoClear";
const milk = createMockGrocery({ id: "milk", version: 4, sortOrder: 0, isDone: true });
const eggs = createMockGrocery({ id: "eggs", version: 2, sortOrder: 1 });
const beet = createMockGrocery({ id: "beet", version: 1, sortOrder: 2 });

let queryClient: ReturnType<typeof createTestQueryClient>;

beforeEach(() => {
  queryClient = createTestQueryClient();
  queryClient.setQueryData(keyOf("config.units"), {});
  queryClient.setQueryData(LIST, {
    ...createMockGroceriesData([milk, eggs, beet]),
    recipeMap: { line: { recipeId: "r1", recipeName: "Pasta" } },
  });
});
afterEach(resetTRPCFake);

const data = () => queryClient.getQueryData<GroceriesData>(LIST)!;
const listed = () => data().groceries.map(({ id, version }) => [id, version]);

function render() {
  const adapter = fakePlatformAdapter();
  const { result } = renderHook(() => useGroceriesMutations(), {
    wrapper: createTestWrapper(queryClient, adapter),
  });
  const shown = () => vi.mocked(adapter.toast.show).mock.lastCall?.[0];

  return { result, adapter, shown, undo: () => act(() => shown()!.onActionPress!()) };
}

describe("undoing a clear", () => {
  it("puts the lines back in their places before the server answers, then as it answers", async () => {
    const { result, shown, undo } = render();

    act(() => result.current.clearGroceries(["milk", "eggs"]));
    const { id } = (await sentCall(CLEAR)).input as { id: string };

    expect(shown()).toMatchObject({
      title: "groceries.page.cleared",
      actionLabel: "groceries.pantry.undo",
      onlyHere: true,
    });
    expect(listed()).toEqual([["beet", 1]]);
    await answerCall(CLEAR, { success: true, stale: false });
    // A reread since no longer names the cleared lines' recipes.
    queryClient.setQueryData(LIST, createMockGroceriesData([beet]));
    undo();
    expect((await sentCall(UNDO)).input).toEqual({ clearId: id });
    expect(listed()).toEqual([
      ["milk", 5],
      ["eggs", 3],
      ["beet", 1],
    ]);
    expect(data().recipeMap).toHaveProperty("line");
    await answerCall(UNDO, {
      restoredGroceries: [
        { ...milk, version: 5 },
        { ...eggs, version: 4, amount: 6 },
      ],
      updatedGroceries: [],
      deletedIds: [],
    });
    expect(listed()).toEqual([
      ["milk", 5],
      ["eggs", 4],
      ["beet", 1],
    ]);
  });

  it("pressed before the clear is answered, waits for it", async () => {
    const { result, undo } = render();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    act(() => result.current.clearDoneInStore(milk.storeId));
    await sentCall(CLEAR);
    undo();
    await vi.waitFor(() => expect(listed()).toHaveLength(3));
    // The clear's own event, late: the answer puts the line back.
    act(() => removeGone(queryClient, LIST, { groceryIds: ["milk"] }));
    await answerCall(CLEAR, { success: true, stale: false });
    await answerCall(UNDO, {
      restoredGroceries: [{ ...milk, version: 5 }],
      updatedGroceries: [],
      deletedIds: [],
    });
    expect(listed()).toEqual([
      ["milk", 5],
      ["eggs", 2],
      ["beet", 1],
    ]);
    invalidate.mockRestore();
  });

  it("takes the lines off again where the server refuses it", async () => {
    const { result, undo } = render();

    act(() => result.current.clearGroceries());
    await answerCall(CLEAR, { success: true, stale: false });
    undo();
    await failCall(UNDO);
    expect(listed()).toEqual([]);
  });

  it("offers Retry where the server fails it, for the same clear", async () => {
    const { result, shown, undo } = render();

    act(() => result.current.clearGroceries(["milk"]));
    const { id } = (await sentCall(CLEAR)).input as { id: string };

    await answerCall(CLEAR, { success: true, stale: false });
    undo();
    await failCall(UNDO);
    expect(shown()).toMatchObject({
      severity: "warning",
      actionLabel: "common.actions.retry",
      onlyHere: true,
    });
    undo();
    expect((await sentCall(UNDO)).input).toEqual({ clearId: id });
    await answerCall(UNDO, {
      restoredGroceries: [{ ...milk, version: 5 }],
      updatedGroceries: [],
      deletedIds: [],
    });
    expect(listed()).toEqual([
      ["milk", 5],
      ["eggs", 2],
      ["beet", 1],
    ]);
  });

  const NOTHING = { restoredGroceries: [], updatedGroceries: [], deletedIds: [] };

  it("says so where nothing came back", async () => {
    const { result, shown, undo } = render();

    act(() => result.current.clearGroceries());
    await answerCall(CLEAR, { success: true, stale: false });
    undo();
    await answerCall(UNDO, NOTHING);
    expect(shown()).toMatchObject({ title: "groceries.page.nothingRestored" });
    expect(shown()!.actionLabel).toBeUndefined();
  });

  it("doesn't say so where the clear itself failed, as nothing had gone", async () => {
    const { result, adapter, undo } = render();

    act(() => result.current.clearGroceries());
    await sentCall(CLEAR);
    undo();
    await failCall(CLEAR);
    await answerCall(UNDO, NOTHING);
    expect(listed()).toHaveLength(3);
    undo();
    await answerCall(UNDO, NOTHING);
    expect(adapter.toast.show).toHaveBeenCalledOnce();
  });

  it("isn't offered for a single delete, nor where nothing is cleared", () => {
    const { result, adapter } = render();

    act(() => {
      result.current.deleteGroceries(["milk"]);
      result.current.clearGroceries(["gone"]);
      result.current.clearDoneInStore("elsewhere");
    });
    expect(adapter.toast.show).not.toHaveBeenCalled();
  });
});
