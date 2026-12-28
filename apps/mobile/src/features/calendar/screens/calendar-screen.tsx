import type { DragListHandle } from "@/components/drag-list/drag-list";
import type { FlatListProps } from "react-native";
import React, { useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { DayCardSkeleton } from "@/components/day-card";
import { DragList } from "@/components/drag-list/drag-list";
import { FoldColumns } from "@/components/fold-columns";
import { TabListMarker } from "@/components/tab-list-marker";
import { TabRootHeader } from "@/components/tab-root-header";
import { useFreshRows } from "@/hooks/use-fresh-rows";
import { useHomeIndicator } from "@/lib/home-indicator";
import { SPRING_FADE_IN, SPRING_FADE_OUT } from "@/lib/motion/layout";
import { PLAN_RECIPE } from "@/lib/page-action";
import { tabListBottomInset } from "@/lib/tab-bar-placement";
import { sharedEntryRoute, TAB_ROUTES } from "@/lib/tab-routes";
import { useTabReselect } from "@/lib/use-tab-reselect";
import { useTabScroll } from "@/lib/use-tab-scroll";
import { useWindowLayout } from "@/lib/window-layout";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { CalendarEntry } from "@norish/shared-react/calendar";
import {
  useCalendarMutations,
  useCalendarRangeQuery,
  usePlanRights,
  usePlanSwitch,
} from "@norish/shared-react/calendar";
import { useToday } from "@norish/shared-react/reader";
import { dateKey } from "@norish/shared/lib/helpers";

import type { DayPage } from "../utils/day-pages";
import type { TimelineRow } from "../utils/timeline-rows";
import { planSwitchItems } from "../components/plan-switch-item";
import { DayHeadingRow, PlannedItemRow, SlotLabelRow } from "../components/timeline-row";
import { TodayControl } from "../components/today-control";
import { useCalendarLinkArrivals } from "../hooks/use-calendar-link-arrivals";
import { useHeldGrowth } from "../hooks/use-held-growth";
import { dayPages, dayTop, pageOf, rowMiddles } from "../utils/day-pages";
import {
  dayRowKey,
  hiddenAbove,
  openingOffset,
  planTimelineDrop,
  rowDay,
  rowHeight,
  rowLayout,
  timelineLanding,
  timelineRows,
} from "../utils/timeline-rows";
import { sideOfToday, todayDirection } from "../utils/today-control";

const SKELETONS = [0, 1, 2, 3];

type ViewableChange = NonNullable<FlatListProps<TimelineRow>["onViewableItemsChanged"]>;

/** How far from an edge, in screens, the timeline grows that edge. */
const GROW_THRESHOLD = 2;

/** A row counts as shown once half of it is on screen; one object, as FlatList asks. */
const VIEWABILITY = { itemVisiblePercentThreshold: 50 };

/** The Calendar tab: web's timeline of day cards, opened on today and growing at either edge as
 * it scrolls. A tap opens a planned item's sheet; a hold lifts it to drag onto another day. */
export function CalendarScreen() {
  const router = useRouter();
  const intl = useIntl();
  // A widget opens the Calendar on a day; without one it opens on today.
  const { day } = useLocalSearchParams<{ day?: string }>();
  const { fontScale } = useWindowDimensions();
  const layout = useWindowLayout();
  const { unfolded, height, sideBar, barSide } = layout;
  // The list runs on under the side bar, so its soft top edge spans the screen; its rows stay clear.
  const underSideBar = { style: barSide.margin(-sideBar), pad: barSide.padding(sideBar) };
  const homeIndicator = useHomeIndicator();
  const todayKey = useToday();
  const { days, grow, calendarData, isRead } = useCalendarRangeQuery();
  const { moveItem } = useCalendarMutations();
  const planSwitch = usePlanSwitch();
  const rights = usePlanRights();
  const listRef = useRef<DragListHandle>(null);
  // What the list shows, which a held drop keeps apart from `rows`.
  const shownRowsRef = useRef<TimelineRow[]>([]);
  const growth = useHeldGrowth(grow);
  const bar = useTabScroll();
  // A day scrolled to sits just under the bar, not behind it.
  const { barBottom } = bar;
  const listTop = barBottom + 12;
  // Unfolded, a screenful of days is a page of two columns, between the bar and Plan recipe.
  const pageSize = { fit: height - listTop - tabListBottomInset(homeIndicator), length: height };
  const pagesOf = (shown: readonly TimelineRow[]) => dayPages(shown, todayKey, pageSize, fontScale);
  /** The offset that puts the day at `index` of `shown` (unfolded, its page) just under the bar. */
  const offsetOf = (shown: readonly TimelineRow[], index: number, laid?: DayPage[]) => {
    if (!unfolded) return openingOffset(shown, index, fontScale, 0, listTop);
    const all = laid ?? pagesOf(shown);
    const page = all[pageOf(all, index)];

    return Math.max(-barBottom, (page?.offset ?? 0) - listTop);
  };
  const scrollToRow = (index: number, animated: boolean) => {
    listRef.current?.scrollToOffset({ offset: offsetOf(shownRowsRef.current, index), animated });
  };
  // The rows on screen, bar included, and the days they belong to, for the way back to today.
  const [shownRows, setShownRows] = useState<TimelineRow[]>([]);
  const shownDays = [...new Set(shownRows.map(rowDay))];
  // Stable: FlatList refuses a new viewability callback after its first render.
  const [onViewable] = useState(() => {
    const changed: ViewableChange = ({ viewableItems }) => {
      setShownRows(viewableItems.map(({ item }) => item));
    };

    return changed;
  });

  const rows = timelineRows(days, calendarData, todayKey);
  // The days the timeline spans and the rows above the shown ones: a change to either adds or
  // removes rows that do not fade in, so the list keeps its place.
  const span = `${dateKey(days[0]!)}..${dateKey(days.at(-1)!)}`;
  const above = hiddenAbove(rows, shownDays[0] ?? "");
  const { fresh } = useFreshRows(rows, isRead, `${span}|${above}`);
  const todayIndex = rows.findIndex((row) => row.key === dayRowKey(todayKey));
  const pages = unfolded ? pagesOf(rows) : [];
  // The shown rows' middles down the list: a row half under the bar is not seen.
  const shownMids = rowMiddles(rows, shownRows, fontScale, unfolded ? pages : undefined);
  const [seen, setSeen] = useState(0);

  useAnimatedReaction(
    () =>
      Math.max(
        0,
        shownMids.findIndex((middle) => middle > bar.offset.get())
      ),
    (at, was) => {
      if (at !== was) scheduleOnRN(setSeen, at);
    },
    [shownMids]
  );
  const topRow = shownRows[seen] ?? shownRows[0];
  const topDay = topRow ? rowDay(topRow) : "";
  // A page is as tall as the screen, so unfolded today's card is told by the scroll instead.
  const todayAt = unfolded ? dayTop(pages, rows, todayKey, fontScale) : null;
  const todayHeight = rows
    .filter((row) => rowDay(row) === todayKey)
    .reduce((sum, row) => sum + rowHeight(row, fontScale), 0);
  const visible = height - barBottom;
  const [scrolledSide, setScrolledSide] = useState<"up" | "down" | null>(null);

  useAnimatedReaction(
    () => sideOfToday(bar.offset.get(), visible, todayAt, todayHeight),
    (side, was) => {
      if (side !== was) scheduleOnRN(setScrolledSide, side);
    },
    [visible, todayAt, todayHeight]
  );
  const direction = unfolded ? scrolledSide : todayDirection(shownDays, todayKey, todayIndex >= 0);
  const dayIndex = day ? rows.findIndex((row) => row.key === dayRowKey(day)) : -1;
  const openIndex = dayIndex < 0 ? todayIndex : dayIndex;
  // The offset the list mounts at, fixed on the first render of rows: a day sits just under the
  // bar from the first frame, and rows added above later are kept in place by the list.
  const [opening, setOpening] = useState<{ y: number; unfolded: boolean; index: number } | null>(
    null
  );
  const [opened, setOpened] = useState(false);

  // A fold or an unfold lays the list out anew, so it opens again on the top shown day.
  if (isRead && opening?.unfolded !== unfolded) {
    const topIndex = rows.findIndex((row) => row.key === dayRowKey(topDay));
    const index = opening && topIndex >= 0 ? topIndex : openIndex;

    setOpening({ y: index < 0 ? 0 : offsetOf(rows, index, pages), unfolded, index });
    setOpened(false);
  }
  const shownIndex = opening?.index ?? openIndex;
  // Unfolded the list counts in pages. Without it the list takes itself to be at the top.
  const openItem = unfolded ? pageOf(pages, shownIndex) : shownIndex;

  // Emptied reads (a household change) unmount the list, so the next one opens afresh.
  if (!isRead && (opening !== null || opened)) {
    setOpening(null);
    setOpened(false);
  }
  const openingAt = opening?.y ?? null;

  // An opening `contentOffset` sends no scroll event, which the list's window (under
  // `initialScrollIndex`) and the title wait for: a half-point scroll after the first layout sends it.
  const sendOpeningScroll = () => {
    if (opened || openingAt === null) return;
    setOpened(true);
    listRef.current?.scrollToOffset({ offset: openingAt + 0.5, animated: false });
  };

  // A link while the timeline is open scrolls to its day, every time it is tapped.
  useCalendarLinkArrivals((linked) => {
    const index = shownRowsRef.current.findIndex((row) => row.key === dayRowKey(linked));

    if (index >= 0) scrollToRow(index, false);
  });

  const scrollToToday = () => {
    const index = shownRowsRef.current.findIndex((row) => row.key === dayRowKey(todayKey));

    if (index >= 0) scrollToRow(index, true);
  };

  // An own entry opens its sheet; a shared plan's recipe its page, read-only; its note nothing.
  const openEntry = (item: CalendarEntry) => {
    const opens = rights.ofEntry(item).opens;
    const recipeId = item.recipeId;

    if (opens === "entry") {
      return () => router.push({ pathname: TAB_ROUTES.calendar.item, params: { id: item.id } });
    }

    return opens === "recipe" && recipeId
      ? () => router.push(sharedEntryRoute(recipeId, item.id))
      : undefined;
  };

  // The tab pressed again while the Calendar shows returns to today.
  useTabReselect(scrollToToday);

  // Closed, no title is drawn: the bar holds the plan switch beside the avatar (canvas). Unfolded,
  // the title holds its place, as the timeline opens already scrolled.
  const atRest = useSharedValue(0);
  const addToGroceries = intl.formatMessage({ id: "groceries.panel.addToGroceries" });
  const header = (
    <TabRootHeader
      action={rights.canAdd ? PLAN_RECIPE : null}
      drawsTitle={unfolded}
      items={[
        ...planSwitchItems(intl, planSwitch),
        {
          type: "button",
          label: addToGroceries,
          accessibilityLabel: addToGroceries,
          identifier: "calendar-planned-meals",
          icon: { type: "sfSymbol", name: "cart" },
          onPress: () => router.push(TAB_ROUTES.calendar.plannedMeals),
        },
      ]}
      offset={unfolded ? atRest : bar.offset}
      title={intl.formatMessage({ id: "calendar.page.title" })}
    />
  );

  // Until a read holds data an empty day is unknown, not empty: a failed first read stays a skeleton.
  if (!isRead) {
    return (
      <View className="bg-background flex-1" testID="calendar-screen">
        {header}
        <ScrollView
          contentContainerStyle={underSideBar.pad}
          // The list's inset, so nothing moves when it replaces the skeleton.
          contentInset={{ top: barBottom }}
          contentInsetAdjustmentBehavior="never"
          scrollEnabled={false}
          style={underSideBar.style}
        >
          {unfolded ? (
            <FoldColumns
              at={0}
              className="gap-3.5"
              left={SKELETONS.slice(0, 2).map((key) => (
                <DayCardSkeleton key={key} className="bg-surface" />
              ))}
              right={SKELETONS.slice(2).map((key) => (
                <DayCardSkeleton key={key} className="bg-surface" />
              ))}
            />
          ) : (
            // The margin each loaded row's slice has, inside the side bar's room.
            <View className="gap-3.5 px-5">
              {SKELETONS.map((key) => (
                <DayCardSkeleton key={key} className="bg-surface" />
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View className="bg-background flex-1" testID="calendar-screen">
      {header}
      <TabListMarker>
        <DragList
          ref={listRef}
          className="flex-1"
          contentContainerStyle={{
            paddingBottom: tabListBottomInset(homeIndicator),
            ...underSideBar.pad,
          }}
          // The bar's inset set here, not by UIKit, which shifts an offset given before it applies.
          contentInset={{ top: barBottom }}
          contentInsetAdjustmentBehavior="never"
          contentOffset={{ x: 0, y: openingAt ?? 0 }}
          edgeInsets={{ top: barBottom, bottom: tabListBottomInset(homeIndicator) }}
          // The rows the list shows, which a held row keeps still while `rows` moves on.
          getItemLayout={(shown, index) => ({ ...rowLayout(shown ?? [], index, fontScale), index })}
          // Only the reader's own entries lift, on a plan that takes a drop; a shared plan's stay put.
          canLift={(item) => rights.canAdd && rights.ofEntry(item.item).canChange}
          initialNumToRender={12}
          initialScrollIndex={openItem < 0 ? undefined : openItem}
          columns={
            unfolded
              ? { fold: layout, pages: (shown) => (shown === rows ? pages : pagesOf(shown)) }
              : undefined
          }
          // As web: a drop lands on its day by the rule, which outlines the day and draws no line.
          landAt={(drop, shown) => timelineLanding(drop, shown, calendarData)}
          // Rows added above keep the ones on screen where they are. No layout spring, as web: a
          // spring holds the cells at their old frames while UIKit measures, so the list jumped.
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          renderHeading={(heading, _index, columnStart) => (
            <Animated.View
              entering={fresh.has(heading) ? SPRING_FADE_IN : undefined}
              exiting={SPRING_FADE_OUT}
            >
              {heading.type === "day" ? (
                <DayHeadingRow
                  heading={columnStart ? { ...heading, gap: false } : heading}
                  // Nothing is added to another household's plan.
                  onAdd={
                    rights.canAdd
                      ? () =>
                          router.push({
                            pathname: TAB_ROUTES.calendar.planRecipe,
                            params: { date: heading.dayKey },
                          })
                      : undefined
                  }
                />
              ) : (
                <SlotLabelRow heading={heading} />
              )}
            </Animated.View>
          )}
          renderItem={(row) => (
            <Animated.View
              entering={fresh.has(row) ? SPRING_FADE_IN : undefined}
              exiting={SPRING_FADE_OUT}
            >
              <PlannedItemRow row={row} onOpen={openEntry(row.item)} />
            </Animated.View>
          )}
          rows={rows}
          scrollIndicatorInsets={{ top: barBottom }}
          sectionOf={(heading) => heading.dayKey}
          style={underSideBar.style}
          shownRef={shownRowsRef}
          testID="calendar-list"
          viewabilityConfig={VIEWABILITY}
          onDrop={(drop) => {
            const plan = planTimelineDrop(drop, calendarData);

            if (!plan || !rights.canAdd) return false;
            moveItem(plan.itemId, plan.date, plan.slot, plan.index);

            return true;
          }}
          onEndReached={() => growth.reached("future")}
          onEndReachedThreshold={GROW_THRESHOLD}
          onHeldChange={growth.heldChange}
          onLayout={sendOpeningScroll}
          onScroll={bar.onScroll}
          onStartReached={() => growth.reached("past")}
          onStartReachedThreshold={GROW_THRESHOLD}
          onViewableItemsChanged={onViewable}
        />
      </TabListMarker>
      <TodayControl direction={direction} homeIndicator={homeIndicator} onPress={scrollToToday} />
    </View>
  );
}
