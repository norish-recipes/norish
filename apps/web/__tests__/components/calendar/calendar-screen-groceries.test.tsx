/** A meal's groceries start at that meal's servings, whatever meal of the recipe came before. */
import type { ReactNode } from "react";
import { useState } from "react";
import { CalendarScreen } from "@/features/calendar/calendar-screen";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";

const meal = (id: string, servings: number) =>
  ({
    id,
    itemType: "recipe",
    recipeId: "r1",
    servings,
    recipeServings: 4,
  }) as PlannedItemFromQuery;

vi.mock("@norish/shared-react/calendar", () => ({
  CalendarRangeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useCalendarSubscription: () => {},
  usePlannedRecipe: () => ({ planned: null, gone: false }),
}));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-11-12" }));
vi.mock("@norish/shared-react/recipes", () => ({ useShareLinkSubscription: () => {} }));
vi.mock("@/hooks/use-is-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/features/calendar/components/header/plan-toggle", () => ({ PlanToggle: () => null }));
vi.mock("@/components/Panel/consumers/mini-recipes", () => ({ default: () => null }));
vi.mock("@/components/share-link-panel", () => ({ default: () => null }));
vi.mock("@/features/calendar/components/panels/edit-note-panel", () => ({
  EditNotePanel: () => null,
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
  DesktopTimeline: ({ onRecipeClick }: { onRecipeClick: (item: PlannedItemFromQuery) => void }) =>
    [meal("monday", 2), meal("friday", 6)].map((item) => (
      <button key={item.id} type="button" onClick={() => onRecipeClick(item)}>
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
