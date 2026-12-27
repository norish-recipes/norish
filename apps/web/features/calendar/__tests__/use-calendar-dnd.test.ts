/** A planned item dropped on another day moves there; a drop anywhere else moves nothing. */
import type { DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import { dayDropId } from "@/components/calendar/day-drop-id";
import { useCalendarDnd } from "@/features/calendar/hooks/use-calendar-dnd";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);

const RANGE_KEY = fakeProcedure("calendar.listItems").queryKey({
  startISO: "2026-11-09",
  endISO: "2026-11-15",
});

const item = (id: string, date: string, slot: "Lunch" | "Dinner"): PlannedItemFromQuery => ({
  id,
  householdId: "household-1",
  joinedHouseholdId: null,
  userId: "user-1",
  date,
  slot,
  sortOrder: 0,
  itemType: "note",
  recipeId: null,
  title: id,
  recipeName: null,
  recipeImage: null,
  servings: null,
  recipeServings: null,
  calories: null,
  version: 1,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const ITEMS = [
  item("soup", "2026-11-11", "Dinner"),
  item("salad", "2026-11-12", "Dinner"),
  item("toast", "2026-11-12", "Lunch"),
];

const CALENDAR = {
  "2026-11-11": ITEMS.slice(0, 1),
  "2026-11-12": ITEMS.slice(1),
};

function render() {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(RANGE_KEY, ITEMS);
  queryClient.setQueryData(fakeProcedure("permissions.get").queryKey(), {
    householdId: "household-1",
  });

  const view = renderHook(() => useCalendarDnd(CALENDAR), {
    wrapper: createTestWrapper(queryClient),
  });
  const dragSoupOnto = (overId: string | null) => {
    act(() =>
      view.result.current.dndContextProps.onDragStart({ active: { id: "soup" } } as DragStartEvent)
    );
    act(() =>
      view.result.current.dndContextProps.onDragEnd({
        active: { id: "soup" },
        over: overId === null ? null : { id: overId },
      } as unknown as DragEndEvent)
    );
  };
  const cached = () => queryClient.getQueryData<PlannedItemFromQuery[]>(RANGE_KEY);

  return { view, dragSoupOnto, cached };
}

describe("useCalendarDnd", () => {
  it("moves an item dropped on another day to the end of its slot there", async () => {
    const { view, dragSoupOnto, cached } = render();

    dragSoupOnto(dayDropId("2026-11-12"));

    await waitFor(() =>
      expect(cached()?.find((i) => i.id === "soup")).toMatchObject({
        date: "2026-11-12",
        slot: "Dinner",
        sortOrder: 1,
      })
    );
    expect(view.result.current.activeItem).toBeNull();
  });

  it.each([
    ["nothing", null],
    ["its own day", dayDropId("2026-11-11")],
    ["another item", "salad"],
  ])("moves nothing when dropped on %s", async (_, overId) => {
    const { view, dragSoupOnto, cached } = render();

    dragSoupOnto(overId);
    // A write's optimistic step runs on the next tick, so give it one.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(cached()).toBe(ITEMS);
    expect(view.result.current.activeItem).toBeNull();
  });

  it("clears the highlighted day and the dragged item when a drag is cancelled", async () => {
    const { view, cached } = render();
    const props = () => view.result.current.dndContextProps;

    act(() => props().onDragStart({ active: { id: "soup" } } as DragStartEvent));
    act(() =>
      props().onDragOver({
        active: { id: "soup" },
        over: { id: dayDropId("2026-11-12") },
      } as unknown as DragOverEvent)
    );
    expect(view.result.current.dragOverDateKey).toBe("2026-11-12");

    act(() => props().onDragCancel());

    expect(view.result.current.dragOverDateKey).toBeNull();
    expect(view.result.current.activeItem).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cached()).toBe(ITEMS);
  });

  it("never lifts an entry of a plan shared with the household", async () => {
    const theirs = { ...item("stew", "2026-11-11", "Dinner"), householdId: "smiths" };
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(RANGE_KEY, [theirs]);
    queryClient.setQueryData(fakeProcedure("permissions.get").queryKey(), {
      householdId: "household-1",
    });
    const view = renderHook(() => useCalendarDnd({ "2026-11-11": [theirs] }), {
      wrapper: createTestWrapper(queryClient),
    });

    act(() =>
      view.result.current.dndContextProps.onDragStart({ active: { id: "stew" } } as DragStartEvent)
    );
    act(() =>
      view.result.current.dndContextProps.onDragEnd({
        active: { id: "stew" },
        over: { id: dayDropId("2026-11-12") },
      } as unknown as DragEndEvent)
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(view.result.current.activeItem).toBeNull();
    expect(queryClient.getQueryData(RANGE_KEY)).toEqual([theirs]);
  });
});
