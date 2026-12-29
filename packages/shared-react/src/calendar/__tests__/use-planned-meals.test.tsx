/** The meals _Add planned meals_ covers, and the servings changed there. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  keyOf,
} from "@norish/shared-react/platform/testing";
import { addDays, dateKey } from "@norish/shared/lib/helpers";

import { REACHABILITY_DEADLINE_MS } from "../../offline/reachability";
import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { usePlannedMeals } from "../use-planned-meals";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const connection = vi.hoisted(() => ({ isOffline: false, probeNow: () => {} }));

vi.mock("../../offline/react/connectivity", async (original) => ({
  ...(await original<object>()),
  useConnectivity: () => connection,
}));

const dayAhead = (days: number) => dateKey(addDays(new Date(), days));
const item = (id: string, days: number, over: object = {}) => ({
  id,
  householdId: "h1",
  date: dayAhead(days),
  slot: "Dinner",
  sortOrder: 0,
  itemType: "recipe",
  recipeId: `r-${id}`,
  recipeName: `Recipe ${id}`,
  title: null,
  servings: null,
  recipeServings: 4,
  version: 1,
  ...over,
});

let planned: object[];
let reads: unknown[];
let edits: unknown[];
let edited: () => Promise<unknown>;

beforeEach(() => {
  connection.isOffline = false;
  planned = [
    item("later", 7),
    item("dinner", 0),
    item("lunch", 0, { slot: "Lunch", servings: 2 }),
    item("note", 1, { itemType: "note", recipeId: null, title: "Leftovers" }),
    item("sixth", 6, { recipeId: null, recipeName: null, title: "Gone stew" }),
  ];
  reads = [];
  edits = [];
  edited = async () => ({ success: true, stale: false });
  serveTRPC(async (path, input) => {
    if (path === "calendar.listItems") {
      reads.push(input);

      return planned;
    }
    if (path === "calendar.editItem") {
      const { itemId, servings } = input as { itemId: string; servings: number };

      edits.push(input);
      const answer = await edited();

      // A read after it shows what it stored.
      planned = planned.map((held) =>
        "id" in held && held.id === itemId ? { ...held, servings, version: 2 } : held
      );

      return answer;
    }
  });
});
afterEach(resetTRPCFake);

async function open(days = 7) {
  const queryClient = createTestQueryClient();
  const adapter = fakePlatformAdapter();

  queryClient.setQueryData(keyOf("permissions.get"), {
    householdId: "h1",
    recipeSharers: [],
    planSharers: [],
  });
  const view = renderHook((props: { days: number }) => usePlannedMeals(props.days), {
    wrapper: createTestWrapper(queryClient, adapter),
    initialProps: { days },
  });

  expect(view.result.current.isLoading).toBe(true);
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));

  return {
    ...view,
    showError: vi.mocked(adapter.showError),
    ids: () => view.result.current.meals.map(({ id }) => id),
  };
}

describe("usePlannedMeals", () => {
  it("gives a read that hangs while Live up at the deadline, and Retry asks anew", async () => {
    vi.useFakeTimers();
    try {
      serveTRPC(() => new Promise(() => {}));
      const { result } = renderHook(() => usePlannedMeals(7), {
        wrapper: createTestWrapper(createTestQueryClient(), fakePlatformAdapter()),
      });
      const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      const now = () => [result.current.isLoading, result.current.isFailed];

      await wait(REACHABILITY_DEADLINE_MS - 100);
      expect(now()).toEqual([true, false]);
      await wait(100);
      expect(now()).toEqual([false, true]);

      act(() => result.current.retry());
      await wait(REACHABILITY_DEADLINE_MS - 100);
      expect(now()).toEqual([true, false]);
      await wait(100);
      expect(now()).toEqual([false, true]);

      serveTRPC(async () => planned);
      act(() => result.current.retry());
      await wait(0);
      expect(now()).toEqual([false, false]);
      expect(result.current.meals).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes on by the meals held once a read that was overdue ends in an error", async () => {
    vi.useFakeTimers();
    try {
      const hanging = Promise.withResolvers<unknown>();
      const queryClient = createTestQueryClient();

      queryClient.setQueryData(keyOf("permissions.get"), {
        householdId: "h1",
        recipeSharers: [],
        planSharers: [],
      });
      queryClient.setQueryData(
        keyOf("calendar.listItems", { startISO: dayAhead(-7), endISO: dayAhead(1) }),
        planned
      );
      serveTRPC(() => hanging.promise);
      const { result } = renderHook(() => usePlannedMeals(7), {
        wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
      });
      const now = () => [result.current.isFailed, result.current.meals.map(({ id }) => id)];

      await act(() => vi.advanceTimersByTimeAsync(REACHABILITY_DEADLINE_MS));
      expect(now()).toEqual([false, ["lunch", "dinner", "sixth"]]);
      hanging.reject(new Error("504"));
      await act(() => vi.advanceTimersByTimeAsync(REACHABILITY_DEADLINE_MS));
      expect(now()).toEqual([false, ["lunch", "dinner", "sixth"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["keeps", true],
    ["drops, the panel never ready,", false],
  ])("%s the meals held while Offline as the connection returns", async (_what, wasReady) => {
    connection.isOffline = true;
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(keyOf("permissions.get"), {
      householdId: "h1",
      recipeSharers: [],
      planSharers: [],
    });
    queryClient.setQueryData(
      keyOf("calendar.listItems", { startISO: dayAhead(-7), endISO: dayAhead(1) }),
      planned
    );
    serveTRPC(async () => {
      throw new Error("down");
    });
    const { result, rerender } = renderHook(() => usePlannedMeals(7), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });
    const now = () => [
      result.current.isLoading,
      result.current.isFailed,
      result.current.meals.length,
    ];

    await act(async () => {});
    expect(now()).toEqual([false, false, 3]);
    if (wasReady) act(() => result.current.noteReady(dayAhead(0)));
    connection.isOffline = false;
    rerender();
    await act(async () => {});
    expect(now()).toEqual(wasReady ? [false, false, 3] : [false, true, 0]);
  });

  it("lists the days' meals in order, no notes, and reads once for any number of days", async () => {
    const { ids, rerender, result } = await open();

    expect(ids()).toEqual(["lunch", "dinner", "sixth"]);
    expect(result.current.meals.map(({ name, servings }) => [name, servings])).toEqual([
      ["Recipe lunch", 2],
      ["Recipe dinner", 4],
      ["Gone stew", 4],
    ]);
    rerender({ days: 8 });
    expect(ids()).toEqual(["lunch", "dinner", "sixth", "later"]);
    rerender({ days: 1 });
    expect(ids()).toEqual(["lunch", "dinner"]);
    expect(reads).toEqual([{ startISO: dayAhead(0), endISO: dayAhead(13) }]);
  });

  it("shows changed servings at once, and saves them once as their popover closes", async () => {
    const { result, unmount } = await open();

    act(() => {
      result.current.setServings("dinner", 5);
      result.current.setServings("dinner", 6);
      result.current.setServings("lunch", 2);
    });
    expect(result.current.meals[1]!.servings).toBe(6);
    expect(edits).toEqual([]);
    await act(() => result.current.saveServings());
    expect(edits).toEqual([{ itemId: "dinner", version: 1, servings: 6 }]);
    expect(result.current.meals[1]!.servings).toBe(6);
    // Closed again, or gone with the panel, there is nothing left to save.
    await act(() => result.current.saveServings());
    unmount();
    expect(edits).toHaveLength(1);
  });

  it("saves servings whose popover goes with the panel", async () => {
    const { result, unmount } = await open();

    act(() => result.current.setServings("dinner", 6));
    unmount();
    await waitFor(() => expect(edits).toEqual([{ itemId: "dinner", version: 1, servings: 6 }]));
  });

  it("shows the meal's own servings again where the change was not saved", async () => {
    const { result } = await open();

    edited = async () => Promise.reject(new Error("down"));
    act(() => result.current.setServings("dinner", 6));
    act(() => void result.current.saveServings());
    await waitFor(() => expect(result.current.meals[1]!.servings).toBe(4));
  });

  it("says a change another device was ahead of was refused, and shows the servings by now", async () => {
    const { result, showError } = await open();
    const read = Promise.withResolvers<void>();
    const elsewhere = [item("dinner", 0, { servings: 3, version: 2 })];

    act(() => result.current.setServings("dinner", 6));
    serveTRPC(async (path) => {
      if (path === "calendar.editItem") return { success: true, stale: true };
      await read.promise;

      return elsewhere;
    });
    await act(async () => expect(await result.current.saveServings()).toBe(false));
    expect(showError).toHaveBeenCalledExactlyOnceWith(
      "common.changedElsewhere.title",
      expect.any(String)
    );
    // Until they are read again, nothing goes at the servings that were refused.
    await act(async () => expect(await result.current.saveServings()).toBe(false));
    await act(async () => read.resolve());
    await waitFor(() => expect(result.current.meals[0]!.servings).toBe(3));
    await act(async () => expect(await result.current.saveServings()).toBe(true));
  });

  it("says a change went through, saved or Queued, and that a failed one did not", async () => {
    const { result } = await open();
    const save = async (servings: number) => {
      act(() => result.current.setServings("dinner", servings));

      return act(() => result.current.saveServings());
    };

    expect(await save(6)).toBe(true);
    edited = async () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await save(7)).toBe(true);
    edited = async () => Promise.reject(new Error("down"));
    expect(await save(8)).toBe(false);
  });

  it("tells a failed read from an empty plan, and reads it again", async () => {
    const plan = planned;

    planned = [];
    const empty = await open();

    expect([empty.ids(), empty.result.current.isFailed]).toEqual([[], false]);
    serveTRPC(async () => Promise.reject(new Error("down")));
    const failed = await open();

    expect(failed.result.current.isFailed).toBe(true);
    serveTRPC(async () => plan);
    act(() => failed.result.current.retry());
    await waitFor(() => expect(failed.ids()).toHaveLength(3));
    expect(failed.result.current.isFailed).toBe(false);
  });
});
