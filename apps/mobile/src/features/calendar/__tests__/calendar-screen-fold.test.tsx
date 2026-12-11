// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({
  width: 466,
  height: 678,
  list: null as null | {
    contentOffset: { y: number };
    onViewableItemsChanged: (info: { viewableItems: { item: unknown }[] }) => void;
  },
}));

vi.mock("react-native", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return {
    ScrollView: Box,
    View: Box,
    useWindowDimensions: () => ({ width: held.width, height: held.height, fontScale: 1 }),
  };
});
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ right: 0 }) }));
vi.mock("react-native-worklets", () => ({ scheduleOnRN: () => {} }));
vi.mock("@/lib/use-tab-scroll", () => import("../../../../__tests__/mocks/use-tab-scroll"));
vi.mock("@/components/drag-list/drag-list", () => ({
  DragList: (props: NonNullable<typeof held.list>) => {
    held.list = props;

    return null;
  },
}));
vi.mock("@/components/day-card", () => ({ DayCardSkeleton: () => null }));
vi.mock("@/components/fold-columns", () => ({ FoldColumns: () => null }));
vi.mock("@/components/tab-list-marker", () => ({
  TabListMarker: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("@/components/tab-root-header", () => ({ TabRootHeader: () => null }));
vi.mock("@/hooks/use-fresh-rows", () => ({ useFreshRows: () => ({ fresh: new Set() }) }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/lib/use-tab-reselect", () => ({ useTabReselect: () => {} }));
vi.mock("@/lib/tab-routes", () => ({ sharedEntryRoute: () => "", TAB_ROUTES: {} }));
vi.mock("@/lib/window-layout", async (actual) => {
  const real = await actual<typeof import("@/lib/window-layout")>();

  return { ...real, useWindowLayout: () => real.windowLayout(held.width, held.height, 84) };
});
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({}) }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-12-11" }));
vi.mock("@norish/shared-react/calendar", async (actual) => ({
  ...(await actual<object>()),
  useCalendarRangeQuery: () => ({
    days: Array.from({ length: 28 }, (_, day) => new Date(2026, 11, day + 1)),
    grow: () => {},
    calendarData: {},
    isRead: true,
  }),
  useCalendarMutations: () => ({ moveItem: () => {} }),
  usePlanRights: () => ({ canAdd: true, ofEntry: () => ({ canChange: true, opens: "entry" }) }),
  usePlanSwitch: () => ({}),
}));
vi.mock("../components/plan-switch-item", () => ({ planSwitchItems: () => [] }));
vi.mock("../components/timeline-row", () => ({
  DayHeadingRow: () => null,
  PlannedItemRow: () => null,
  SlotLabelRow: () => null,
}));
vi.mock("../components/today-control", () => ({ TodayControl: () => null }));
vi.mock("../hooks/use-calendar-link-arrivals", () => ({ useCalendarLinkArrivals: () => {} }));
vi.mock("../hooks/use-held-growth", () => ({
  useHeldGrowth: () => ({ reached: () => {}, heldChange: () => {} }),
}));

const { CalendarScreen } = await import("../screens/calendar-screen");
const { dayRowKey, openingOffset, timelineRows } = await import("../utils/timeline-rows");

describe("CalendarScreen across a fold", () => {
  it("keeps the top shown day at the top instead of going back to today", () => {
    const { rerender } = render(<CalendarScreen />);
    const rows = timelineRows(
      Array.from({ length: 28 }, (_, day) => new Date(2026, 11, day + 1)),
      {},
      "2026-12-11"
    );
    const nextWeek = rows.findIndex((row) => row.key === dayRowKey("2026-12-18"));

    act(() =>
      held.list?.onViewableItemsChanged({
        viewableItems: rows.slice(nextWeek, nextWeek + 3).map((item) => ({ item })),
      })
    );
    held.width = 951;
    held.height = 669;
    rerender(<CalendarScreen />);
    held.width = 466;
    held.height = 678;
    rerender(<CalendarScreen />);

    expect(held.list?.contentOffset.y).toBe(openingOffset(rows, nextWeek, 1, 0, 12));
  });
});
