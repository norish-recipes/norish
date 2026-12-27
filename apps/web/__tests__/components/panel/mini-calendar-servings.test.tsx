/** Planning from a card: the servings start at the recipe's, and none show before it is read. */
import type { ReactNode } from "react";
import MiniCalendar from "@/components/Panel/consumers/mini-calendar";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ recipe: null as { id: string; servings: number } | null }));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  Panel.Body = Panel;

  return { default: Panel, PanelPortal: Panel };
});
vi.mock("@/components/Panel/consumers/after-planning", () => ({
  useAfterPlanning: () => ({ afterPlanning: vi.fn(), afterPlanningPanel: null }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useRecipeQuery: () => ({ recipe: held.recipe }),
}));
vi.mock("@norish/shared-react/calendar", () => ({
  usePlanOnDay: () => vi.fn(),
  useMiniCalendar: () => ({
    days: [new Date(2026, 10, 12)],
    todayKey: "2026-11-12",
    todayIndex: 0,
    calendarData: {},
    isLoading: false,
  }),
}));

describe("the planning panel's servings", () => {
  it("wait for the recipe, then step from its own", () => {
    const { rerender } = render(<MiniCalendar open recipeId="r1" onOpenChange={() => {}} />);

    expect(screen.queryByRole("button", { name: "increaseServings" })).toBeNull();

    held.recipe = { id: "r1", servings: 4 };
    rerender(<MiniCalendar open recipeId="r1" onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "increaseServings" }));
    expect(screen.getByTestId("servings-value").textContent).toBe("5");
  });
});
