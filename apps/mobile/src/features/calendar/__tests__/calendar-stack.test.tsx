// @vitest-environment jsdom
/** The signed-in shell subscribes to the calendar once; its tab adds no second subscription. */
import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const subscription = vi.hoisted(() => vi.fn());

vi.mock("@/lib/window-layout", () => ({ useSideBarScreens: () => ({}) }));
vi.mock("@/components/sheet-options", () => ({
  FIT_SHEET_OPTIONS: {},
  SEARCH_SHEET_OPTIONS: {},
  SHEET_OPTIONS: {},
}));
vi.mock("@/lib/after-sheet", () => ({ useSheetExit: () => undefined }));
vi.mock("expo-router", () => ({
  Stack: Object.assign(({ children }: { children: ReactNode }) => <>{children}</>, {
    Screen: () => null,
  }),
}));
vi.mock("@norish/shared-react/calendar", () => ({
  CalendarRangeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useCalendarSubscription: subscription,
  useSharedPlanSubscription: subscription,
}));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-11-28" }));

const { CalendarStack } = await import("../components/calendar-stack");

describe("CalendarStack", () => {
  it("leaves the calendar's realtime to the shell, so one word is handled once", () => {
    render(<CalendarStack />);

    expect(subscription).not.toHaveBeenCalled();
  });
});
