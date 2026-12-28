import type { ReactNode } from "react";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Text, View } from "react-native";
import { formatDay } from "@/components/day-card";
import { EmptyCard } from "@/components/empty-card";
import { Segmented } from "@/components/segmented";
import { CountPopover } from "@/components/servings-popover";
import { Sheet, SheetScrollView } from "@/components/sheet";
import { closeSheet } from "@/lib/after-sheet";
import { useText } from "@/lib/i18n/use-text";
import { HStack, Image, Text as NativeText } from "@expo/ui/swift-ui";
import { useIntl } from "react-intl";

import type { MealAhead } from "@norish/shared-react/calendar";
import { usePlannedMeals } from "@norish/shared-react/calendar";
import { slotTranslationKeys } from "@norish/shared-react/calendar/todays-meals";
import { useMealGroceries } from "@norish/shared-react/groceries";
import { useDevicePreference } from "@norish/shared-react/reader";
import { useMealFoods } from "@norish/shared-react/recipes";
import { PLANNED_MEALS_DAYS_MAX } from "@norish/shared/contracts/zod/device-preferences";
import { parseDateKey } from "@norish/shared/lib/helpers";

import { ByGroceries } from "../components/planned-meals-by-groceries";
import { ByMeal, PlannedMealsSkeleton } from "../components/planned-meals-by-meal";
import { NeedsConnection } from "../components/scan-parts";

const VIEWS = ["byMeal", "byGroceries"] as const;

/** Adds the groceries of several of the household's Planned Meals at once: a sheet over Groceries
 * and over the calendar, each opening starting from what is to buy. */
export function AddPlannedMealsScreen() {
  const intl = useIntl();
  const text = useText();
  const [days, setDays] = useDevicePreference("plannedMealsDays");
  const [view, setView] = useState<(typeof VIEWS)[number]>("byMeal");
  const planned = usePlannedMeals(days);
  const { meals, today } = planned;
  const foods = useMealFoods(meals);
  const choice = useMealGroceries(
    meals.map(({ id, servings }, index) => ({ id, servings, ...foods[index]! })),
    { locale: intl.locale, plan: planned, onAdded: closeSheet }
  );
  const openDraftRef = useRef<(() => void) | null>(null);
  const [adds, setAdds] = useState(0);
  const add = useEffectEvent(() => void choice.add());

  // A render after the press, so the line it submitted is in the choice.
  useEffect(() => {
    if (adds > 0) add();
  }, [adds]);

  /** "Today · Dinner", "Mon, Dec 28 · Lunch". */
  const timeOf = ({ date, slot }: MealAhead, instead?: string) =>
    `${date === today ? text("calendar.mobile.today") : formatDay(intl, parseDateKey(date))} · ${
      instead ?? text(`common.slots.${slotTranslationKeys[slot]}`)
    }`;
  const hasViews = choice.state === "loading" || choice.state === "ready";
  let body: ReactNode;

  if (choice.state === "failed") {
    body = (
      <EmptyCard
        action={{
          label: text("common.actions.retry"),
          icon: "refresh-outline",
          testID: "planned-meals-retry",
          onPress: choice.retry,
        }}
        icon="alert-circle-outline"
        placement="sheet"
        testID="planned-meals-failed"
        title={text("groceries.plannedMeals.failed")}
      />
    );
  } else if (choice.state === "empty") {
    body = (
      <EmptyCard
        icon="calendar-outline"
        placement="sheet"
        testID="planned-meals-empty"
        title={text("groceries.plannedMeals.empty")}
      />
    );
  } else if (choice.state === "loading") {
    body = <PlannedMealsSkeleton />;
  } else if (view === "byGroceries") {
    body = (
      <ByGroceries choice={choice} meals={meals} openDraftRef={openDraftRef} timeOf={timeOf} />
    );
  } else {
    body = (
      <ByMeal
        choice={choice}
        meals={meals}
        openDraftRef={openDraftRef}
        timeOf={timeOf}
        unreadable={
          new Set(
            meals.flatMap(({ id }, index) => (foods[index]!.state === "unreadable" ? [id] : []))
          )
        }
        onServings={planned.setServings}
        onServingsChosen={planned.saveServings}
      />
    );
  }

  return (
    <Sheet
      confirm={{
        label: text("common.actions.add"),
        disabled: !choice.canAdd,
        onPress: () => {
          openDraftRef.current?.();
          setAdds((count) => count + 1);
        },
      }}
      name="add-planned-meals"
      title={text("groceries.plannedMeals.title")}
    >
      <View className="gap-3 px-4 pt-1 pb-3">
        {choice.isOffline ? (
          <View className="items-center">
            <NeedsConnection testID="planned-meals-offline">
              {text("groceries.plannedMeals.needsConnection")}
            </NeedsConnection>
          </View>
        ) : null}
        <View className="flex-row items-center justify-end gap-2">
          {hasViews ? (
            <View className="min-w-0 flex-1">
              <Segmented
                segments={VIEWS.map((value) => ({
                  value,
                  label: text(`groceries.plannedMeals.${value}`),
                  testID: `planned-meals-${value}`,
                }))}
                tabsLabel={text("groceries.plannedMeals.title")}
                testID="planned-meals-view"
                value={view}
                onChange={setView}
              />
            </View>
          ) : null}
          <CountPopover
            chip={
              <HStack spacing={6}>
                <NativeText>{text("groceries.plannedMeals.dayCount", { count: days })}</NativeText>
                <Image size={12} systemName="chevron.down" />
              </HStack>
            }
            count={days}
            decreaseLabel={text("groceries.plannedMeals.fewerDays")}
            increaseLabel={text("groceries.plannedMeals.moreDays")}
            label={text("groceries.plannedMeals.days")}
            max={PLANNED_MEALS_DAYS_MAX}
            testID="planned-meals-days"
            onChange={setDays}
          />
        </View>
        {choice.pantryUnavailable ? (
          <Text className="text-muted px-2 text-sm" testID="planned-meals-pantry-unavailable">
            {text("groceries.panel.pantryUnavailable")}
          </Text>
        ) : null}
      </View>
      <SheetScrollView nested contentClassName="gap-4" testID="planned-meals-list">
        {body}
      </SheetScrollView>
    </Sheet>
  );
}
