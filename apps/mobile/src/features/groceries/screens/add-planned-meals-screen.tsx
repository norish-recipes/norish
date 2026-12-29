import type { ReactNode } from "react";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { Segmented } from "@/components/segmented";
import { CountPopover } from "@/components/servings-popover";
import { Sheet, SheetScrollView } from "@/components/sheet";
import { closeSheet } from "@/lib/after-sheet";
import { useText } from "@/lib/i18n/use-text";
import { HStack, Image, Text as NativeText } from "@expo/ui/swift-ui";
import { useIntl } from "react-intl";

import { usePlannedMeals } from "@norish/shared-react/calendar";
import {
  mealsToBuy,
  unreadableMeals,
  useMealGroceries,
  useMealTime,
  usePanelOpening,
} from "@norish/shared-react/groceries";
import { useDevicePreference } from "@norish/shared-react/reader";
import { useMealFoods } from "@norish/shared-react/recipes";
import { PLANNED_MEALS_DAYS_MAX } from "@norish/shared/contracts/zod/device-preferences";

import { ByGroceries } from "../components/planned-meals-by-groceries";
import { ByMeal, PlannedMealsSkeleton } from "../components/planned-meals-by-meal";

const VIEWS = ["byMeal", "byGroceries"] as const;

/** `onRetry` opens it anew: what the failed opening did without counts again. */
function AddPlannedMealsSheet({ onRetry }: { onRetry: () => void }) {
  const intl = useIntl();
  const text = useText();
  const [days, setDays] = useDevicePreference("plannedMealsDays");
  const [view, setView] = useState<(typeof VIEWS)[number]>("byMeal");
  const planned = usePlannedMeals(days);
  const { meals } = planned;
  const foods = useMealFoods(meals, planned.readyOn !== null);
  const toBuy = mealsToBuy(meals, foods);
  const choice = useMealGroceries(toBuy, {
    locale: intl.locale,
    plan: planned,
    onAdded: closeSheet,
  });
  const timeOf = useMealTime(planned.today, intl.locale);
  /** The sheet's own controls submit the line being written first, as the choice's actions do. */
  const submitFirst =
    <Args extends unknown[]>(act: (...args: Args) => void) =>
    (...args: Args) => {
      choice.submitOpenLine();
      act(...args);
    };
  const hasViews = choice.state === "loading" || choice.state === "ready";
  let body: ReactNode;

  if (choice.state === "failed") {
    body = (
      <EmptyCard
        action={{
          label: text("common.actions.retry"),
          icon: "refresh-outline",
          testID: "planned-meals-retry",
          onPress: () => {
            choice.retry();
            if (!choice.wasReady) onRetry();
          },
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
    body = <ByGroceries choice={choice} meals={meals} timeOf={timeOf} />;
  } else {
    body = (
      <ByMeal
        choice={choice}
        meals={meals}
        timeOf={timeOf}
        unreadable={unreadableMeals(toBuy)}
        onServings={submitFirst(planned.setServings)}
        onServingsChosen={planned.saveServings}
      />
    );
  }

  return (
    <Sheet
      confirm={{
        label: text("common.actions.add"),
        disabled: !choice.canAdd,
        onPress: () => void choice.add(),
      }}
      name="add-planned-meals"
      title={text("groceries.plannedMeals.title")}
    >
      <View className="gap-3 px-4 pt-1 pb-3">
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
                onChange={submitFirst(setView)}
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
            onChange={submitFirst(setDays)}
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

/** Adds the groceries of several of the household's Planned Meals at once: a sheet over Groceries
 * and over the calendar, each opening starting from what is to buy. */
export function AddPlannedMealsScreen() {
  const [opening, reopen] = usePanelOpening();

  return <AddPlannedMealsSheet key={opening} onRetry={reopen} />;
}
