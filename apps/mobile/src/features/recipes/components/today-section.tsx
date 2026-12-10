import type { ScrollViewInstance } from "react-native";
import React, { useRef } from "react";
import { ScrollView, Text, View } from "react-native";
import { useWindowLayout } from "@/lib/window-layout";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { useTodaysMeals } from "@norish/shared-react/calendar";
import { firstSlotFrom, nextMealSlot } from "@norish/shared-react/calendar/todays-meals";

import { useReopenOnNextMeal } from "../hooks/use-reopen-on-next-meal";
import {
  TODAY_CARD,
  TODAY_ROW_GAP,
  TodayAddCard,
  TodayPlannedCard,
  useTodayCardStep,
} from "./today-slot-card";

type Today = ReturnType<typeof useTodaysMeals>;

/** The row of slot cards, opened on the next meal, again when the app resumes or the day turns. */
function TodayRow({ today }: { today: Today }) {
  const { itemsBySlot, visibleSlots } = today;
  const step = useTodayCardStep();
  // Unfolded, every slot's card fits: the row neither opens part-way along nor snaps.
  const { unfolded } = useWindowLayout();
  const rowRef = useRef<ScrollViewInstance>(null);
  const draggingRef = useRef(false);
  const opensAt = () => {
    if (unfolded) return 0;

    const next = firstSlotFrom(visibleSlots, nextMealSlot(new Date().getHours()));

    return Math.max(next ? visibleSlots.indexOf(next) : 0, 0) * step;
  };

  // Not while the person is scrolling the row.
  useReopenOnNextMeal(() => {
    if (!draggingRef.current) rowRef.current?.scrollTo({ x: opensAt(), animated: false });
  }, today.todayDate.getTime());

  return (
    <ScrollView
      key={unfolded ? "unfolded" : "closed"}
      ref={rowRef}
      horizontal
      contentContainerClassName={`${TODAY_ROW_GAP} px-5 pt-[18px]`}
      contentOffset={{ x: opensAt(), y: 0 }}
      decelerationRate="fast"
      showsHorizontalScrollIndicator={false}
      snapToOffsets={unfolded ? undefined : visibleSlots.map((_, index) => index * step)}
      testID="today-row"
      onMomentumScrollEnd={() => (draggingRef.current = false)}
      onScrollBeginDrag={() => (draggingRef.current = true)}
      onScrollEndDrag={({ nativeEvent }) => {
        if (nativeEvent.velocity?.x === 0) draggingRef.current = false;
      }}
    >
      {visibleSlots.map((slot) => {
        const [first, ...others] = itemsBySlot[slot];

        return first ? (
          <TodayPlannedCard key={slot} item={first} overflow={others.length} slot={slot} />
        ) : (
          <TodayAddCard key={slot} slot={slot} />
        );
      })}
    </ScrollView>
  );
}

/** Today's date, then its slots; a skeleton the size of the cards until the plan is known. */
export function TodaySection({ today }: { today: Today }) {
  const intl = useIntl();
  // Closed the row shows three cards, the last cut off; unfolded all four slots.
  const { unfolded } = useWindowLayout();

  return (
    <View testID="today-section">
      <View className="flex-row items-baseline gap-2 px-5 pt-0.5">
        <Text className="text-foreground text-2xl font-semibold">
          {intl.formatMessage({ id: "calendar.mobile.today" })}
        </Text>
        <Text className="text-muted text-base leading-[19px]" testID="today-date">
          {intl.formatDate(today.todayDate, { weekday: "long", month: "short", day: "numeric" })}
        </Text>
      </View>
      {today.isLoading ? (
        <View
          className={`flex-row overflow-hidden px-5 pt-[18px] ${TODAY_ROW_GAP}`}
          testID="today-skeleton"
        >
          {Array.from({ length: unfolded ? 4 : 3 }, (_, key) => (
            <Skeleton key={key} className={TODAY_CARD} />
          ))}
        </View>
      ) : (
        <TodayRow today={today} />
      )}
    </View>
  );
}
