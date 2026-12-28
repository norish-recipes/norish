/** The meals _Add planned meals_ covers, and the servings changed there. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  keyOf,
} from "@norish/shared-react/platform/testing";
import { addDays, dateKey } from "@norish/shared/lib/helpers";

import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { usePlannedMeals } from "../use-planned-meals";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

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

  queryClient.setQueryData(keyOf("permissions.get"), {
    householdId: "h1",
    recipeSharers: [],
    planSharers: [],
  });
  const view = renderHook((props: { days: number }) => usePlannedMeals(props.days), {
    wrapper: createTestWrapper(queryClient),
    initialProps: { days },
  });

  expect(view.result.current.isLoading).toBe(true);
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));

  return { ...view, ids: () => view.result.current.meals.map(({ id }) => id) };
}

describe("usePlannedMeals", () => {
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
    await act(async () => result.current.saveServings());
    expect(edits).toEqual([{ itemId: "dinner", version: 1, servings: 6 }]);
    expect(result.current.meals[1]!.servings).toBe(6);
    // Closed again, or gone with the panel, there is nothing left to save.
    await act(async () => result.current.saveServings());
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
    act(() => result.current.saveServings());
    await waitFor(() => expect(result.current.meals[1]!.servings).toBe(4));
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
