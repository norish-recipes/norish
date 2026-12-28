// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useEffect } from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const held = vi.hoisted(() => ({
  width: 466,
  height: 678,
  // The tab's bar bottom and how far down the list it reaches.
  barBottom: 0,
  offset: 0,
  isRead: true,
  // The skeleton's scroll view.
  scroll: null as null | {
    contentContainerClassName?: string;
    contentContainerStyle?: { paddingRight?: number };
  },
  list: null as null | {
    contentOffset: { y: number };
    style?: { marginRight: number };
    contentContainerStyle?: { paddingRight?: number };
    onViewableItemsChanged: (info: { viewableItems: { item: unknown }[] }) => void;
  },
}));

vi.mock("react-native", () => {
  const Box = ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  );

  return {
    ScrollView: (props: NonNullable<typeof held.scroll> & { children?: ReactNode }) => {
      held.scroll = props;

      return <Box>{props.children}</Box>;
    },
    View: Box,
    useWindowDimensions: () => ({ width: held.width, height: held.height, fontScale: 1 }),
  };
});
vi.mock("react-native-reanimated", async () => ({
  ...(await import("../../../../__tests__/mocks/reanimated")),
  // A reaction runs after each render, as the UI thread would after a frame.
  useAnimatedReaction: <T,>(prepare: () => T, react: (now: T, was: T | null) => void) =>
    useEffect(() => react(prepare(), null)),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ right: 0 }) }));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: <A extends unknown[]>(run: (...args: A) => void, ...args: A) => run(...args),
}));
vi.mock("@/lib/use-tab-scroll", async () => {
  const { useTabScroll } = await import("../../../../__tests__/mocks/use-tab-scroll");

  return {
    useTabScroll: () => ({
      ...useTabScroll(),
      barBottom: held.barBottom,
      offset: { get: () => held.offset },
    }),
  };
});
vi.mock("@/components/drag-list/drag-list", () => ({
  DragList: (props: NonNullable<typeof held.list>) => {
    held.list = props;

    return null;
  },
}));
vi.mock("@/components/day-card", () => ({
  DayCardSkeleton: () => <i data-testid="day-card-skeleton" />,
}));
vi.mock("@/components/fold-columns", () => ({ FoldColumns: () => null }));
vi.mock("@/components/tab-list-marker", () => ({
  TabListMarker: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("@/components/tab-root-header", () => ({
  TabRootHeader: ({ items }: { items: { identifier?: string; onPress?: () => void }[] }) =>
    items.map(({ identifier, onPress }) => (
      <button key={identifier} data-testid={identifier} type="button" onClick={onPress} />
    )),
}));
vi.mock("@/hooks/use-fresh-rows", () => ({ useFreshRows: () => ({ fresh: new Set() }) }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/lib/use-tab-reselect", () => ({ useTabReselect: () => {} }));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [
    held.width,
    held.height,
    84,
  ])
);
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({ push }) }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-12-11" }));
vi.mock("@norish/shared-react/calendar", async (actual) => ({
  ...(await actual<object>()),
  useCalendarRangeQuery: () => ({
    days: Array.from({ length: 28 }, (_, day) => new Date(2026, 11, day + 1)),
    grow: () => {},
    calendarData: {},
    isRead: held.isRead,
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

  it("keeps the first day seen below the bar, not one hidden under it", async () => {
    const { windowLayout } = await import("@/lib/window-layout");
    const rows = timelineRows(
      Array.from({ length: 28 }, (_, day) => new Date(2026, 11, day + 1)),
      {},
      "2026-12-11"
    );
    const today = rows.findIndex((row) => row.key === dayRowKey("2026-12-11"));
    const unfoldedOnToday = () => {
      held.width = 951;
      held.height = 669;
      const fresh = render(<CalendarScreen />);
      const y = held.list?.contentOffset.y;

      fresh.unmount();

      return y;
    };
    held.barBottom = windowLayout(466, 678, 84).barHeight;
    const onToday = unfoldedOnToday();

    held.width = 466;
    held.height = 678;
    const { rerender } = render(<CalendarScreen />);

    // Today sits under the bar, which hides the end of the day before, still on screen.
    held.offset = (held.list?.contentOffset.y ?? 0) + held.barBottom;
    act(() =>
      held.list?.onViewableItemsChanged({
        viewableItems: rows.slice(today - 1, today + 8).map((item) => ({ item })),
      })
    );
    held.width = 951;
    held.height = 669;
    rerender(<CalendarScreen />);

    expect(held.list?.contentOffset.y).toBe(onToday);
  });

  it("keeps the first day seen below the bar when unfolded between two pages", async () => {
    const { windowLayout } = await import("@/lib/window-layout");
    const { tabListBottomInset } = await import("@/lib/tab-bar-placement");
    const { dayPages, dayTop } = await import("../utils/day-pages");
    const rows = timelineRows(
      Array.from({ length: 28 }, (_, day) => new Date(2026, 11, day + 1)),
      {},
      "2026-12-11"
    );
    const at = (day: string) => rows.findIndex((row) => row.key === dayRowKey(day));

    held.width = 951;
    held.height = 669;
    held.barBottom = windowLayout(951, 669, 84).barHeight;
    const listTop = held.barBottom + 12;
    const pages = dayPages(rows, "2026-12-11", {
      fit: 669 - listTop - tabListBottomInset(0),
      length: 669,
    });
    const { rerender } = render(<CalendarScreen />);

    // Scrolled on until today and the day after are under the bar, their page still on screen.
    held.offset = (dayTop(pages, rows, "2026-12-13") ?? 0) - 10;
    act(() =>
      held.list?.onViewableItemsChanged({
        viewableItems: rows.slice(at("2026-12-11"), at("2026-12-25")).map((item) => ({ item })),
      })
    );
    held.width = 466;
    held.height = 678;
    rerender(<CalendarScreen />);

    expect(held.list?.contentOffset.y).toBe(openingOffset(rows, at("2026-12-13"), 1, 0, listTop));
  });
});

describe("CalendarScreen beside a side bar", () => {
  it("runs the list under the side bar and keeps its rows clear of it", () => {
    held.width = 466;
    held.height = 678;
    render(<CalendarScreen />);

    expect(held.list?.style).toEqual({ marginRight: -84 });
    expect(held.list?.contentContainerStyle?.paddingRight).toBe(84);
  });

  it("keeps the loading skeleton's page margin beside the side bar's room", () => {
    held.width = 466;
    held.height = 678;
    held.isRead = false;
    const { getAllByTestId } = render(<CalendarScreen />);
    held.isRead = true;

    expect(held.scroll?.contentContainerStyle).toEqual({ paddingRight: 84 });
    expect(held.scroll?.contentContainerClassName).toBeUndefined();
    expect(getAllByTestId("day-card-skeleton")[0]?.parentElement?.className).toContain("px-5");
  });
});

it("opens Add planned meals from the cart in the header", () => {
  const { getByTestId } = render(<CalendarScreen />);

  fireEvent.click(getByTestId("calendar-planned-meals"));
  expect(push).toHaveBeenCalledExactlyOnceWith("/calendar/planned-meals");
});
