/** The edit panel follows the plan's own item, and a meal's groceries start at that meal's servings,
 * whatever meal of the recipe came before. */
import type { ReactNode } from "react";
import { useState } from "react";
import { CalendarScreen } from "@/features/calendar/calendar-screen";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";

const meal = (id: string, servings: number) =>
  ({
    id,
    itemType: "recipe",
    recipeId: "r1",
    servings,
    recipeServings: 4,
  }) as PlannedItemFromQuery;

// The calendar's range, as its cache holds it now.
const plan = vi.hoisted(() => ({ items: [] as PlannedItemFromQuery[] }));

beforeEach(() => {
  plan.items = [meal("monday", 2), meal("friday", 6)];
});

vi.mock("@norish/shared-react/calendar", () => ({
  CalendarRangeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useCalendarSubscription: () => {},
  usePlannedItem: (id: string | null) => {
    const item = plan.items.find((candidate) => candidate.id === id) ?? null;

    return { item, gone: !item };
  },
  usePlannedRecipe: () => ({ planned: null, gone: false }),
}));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-11-12" }));
vi.mock("@norish/shared-react/recipes", () => ({ useShareLinkSubscription: () => {} }));
vi.mock("@/hooks/use-is-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/features/calendar/components/header/plan-toggle", () => ({ PlanToggle: () => null }));
vi.mock("@/components/Panel/consumers/mini-recipes", () => ({ default: () => null }));
vi.mock("@/components/share-link-panel", () => ({ default: () => null }));
vi.mock("@/features/calendar/components/panels/edit-note-panel", () => ({
  EditNotePanel: ({ note }: { note: PlannedItemFromQuery }) => (
    <p>{`editing note ${note.title}`}</p>
  ),
}));
vi.mock("@/features/calendar/components/panels/edit-planned-recipe-panel", () => ({
  EditPlannedRecipePanel: ({
    item,
    onGroceries,
  }: {
    item: PlannedItemFromQuery;
    onGroceries: (servings: number) => void;
  }) => (
    <>
      <p>{`editing ${item.id} for ${item.servings}`}</p>
      <button type="button" onClick={() => onGroceries(item.servings!)}>
        groceries
      </button>
      <button type="button" onClick={() => onGroceries(9)}>
        groceries for 9
      </button>
    </>
  ),
}));
vi.mock("@/features/calendar/components/timeline/mobile-timeline", () => ({
  MobileTimeline: () => null,
}));
vi.mock("@/features/calendar/components/timeline/desktop-timeline", () => ({
  DesktopTimeline: ({
    onNoteClick,
    onRecipeClick,
  }: Record<"onNoteClick" | "onRecipeClick", (item: PlannedItemFromQuery) => void>) =>
    plan.items.map((item) => (
      <button
        key={item.id}
        type="button"
        onClick={() => (item.itemType === "note" ? onNoteClick : onRecipeClick)(item)}
      >
        {item.id}
      </button>
    )),
}));
// Holds its servings for as long as it is mounted, as the panel's scaler does.
vi.mock("@/components/Panel/consumers/mini-groceries", () => ({
  default: function MiniGroceries({
    initialServings,
    plannedItemId,
  }: {
    initialServings: number;
    plannedItemId?: string;
  }) {
    const [servings] = useState(initialServings);

    return <p>{`${plannedItemId} for ${servings}`}</p>;
  },
}));

describe("the edit panel", () => {
  it("shows the meal as the plan holds it now, and its groceries start there", () => {
    const { rerender } = render(<CalendarScreen />);

    fireEvent.click(screen.getByText("monday"));
    plan.items = [meal("monday", 5)];
    rerender(<CalendarScreen />);
    expect(screen.getByText("editing monday for 5")).toBeTruthy();

    fireEvent.click(screen.getByText("groceries"));
    expect(screen.getByText("monday for 5")).toBeTruthy();
  });

  it.each([
    ["deleted", []],
    ["a note now", [{ ...meal("monday", 2), itemType: "note", recipeId: null }]],
  ])("closes once the meal is %s", (_, items) => {
    const { rerender } = render(<CalendarScreen />);

    fireEvent.click(screen.getByText("monday"));
    plan.items = items as PlannedItemFromQuery[];
    rerender(<CalendarScreen />);

    expect(screen.queryByText(/^editing/)).toBeNull();
  });

  it("shows a note as the plan holds it now, and closes once it is deleted", () => {
    const note = { id: "leftovers", itemType: "note", title: "Soup" } as PlannedItemFromQuery;

    plan.items = [note];
    const { rerender } = render(<CalendarScreen />);

    fireEvent.click(screen.getByText("leftovers"));
    plan.items = [{ ...note, title: "Stew" }];
    rerender(<CalendarScreen />);
    expect(screen.getByText("editing note Stew")).toBeTruthy();

    plan.items = [];
    rerender(<CalendarScreen />);
    expect(screen.queryByText(/^editing/)).toBeNull();
  });
});

describe("a planned meal's groceries", () => {
  it("start at each meal's own servings, and are added for that meal", () => {
    render(<CalendarScreen />);

    fireEvent.click(screen.getByText("monday"));
    fireEvent.click(screen.getByText("groceries"));
    expect(screen.getByText("monday for 2")).toBeTruthy();

    fireEvent.click(screen.getByText("friday"));
    fireEvent.click(screen.getByText("groceries"));
    expect(screen.getByText("friday for 6")).toBeTruthy();
  });

  it("start at the servings the panel saved", () => {
    render(<CalendarScreen />);

    fireEvent.click(screen.getByText("monday"));
    fireEvent.click(screen.getByText("groceries for 9"));
    expect(screen.getByText("monday for 9")).toBeTruthy();
  });
});
