import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { GROCERY_LINE_ROW } from "@/components/grocery-line-row";
import {
  GroceryLinesSection,
  GroceryLinesSectionSkeleton,
} from "@/components/grocery-lines-section";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { ServingsPopover } from "@/components/servings-popover";
import { SliceHairline } from "@/components/slice-row";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { spokenLabel } from "@/lib/spoken-label";
import { Skeleton } from "heroui-native";

import type { MealAhead } from "@norish/shared-react/calendar";
import type { MealGroceriesChoice } from "@norish/shared-react/groceries";

import type { OpenDraft } from "../hooks/use-line-draft";
import { PlannedLineRow, RowChevron, RowTick } from "./planned-line-row";

/** What the meals look like while they load. */
export function PlannedMealsSkeleton() {
  return (
    <View testID="planned-meals-loading">
      <GroceryLinesSectionSkeleton>
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} className={GROCERY_LINE_ROW}>
            <SliceHairline first={false} />
            <Skeleton className="size-6 rounded-full" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-3/5 rounded-md" />
              <Skeleton className="h-3 w-2/5 rounded-md" />
            </View>
            <Skeleton className="h-8 w-14 rounded-full" />
          </View>
        ))}
      </GroceryLinesSectionSkeleton>
    </View>
  );
}

/** An opened meal: what it needs, and what of that is in the Pantry as a section of its own. */
function OpenedMeal({
  mealId,
  choice,
  openDraftRef,
}: {
  mealId: string;
  choice: MealGroceriesChoice;
  openDraftRef: OpenDraft;
}) {
  const text = useText();
  const { toBuy, inPantry, inPantryCount } = choice.linesOf(mealId);
  const rows = (lines: typeof toBuy) =>
    lines.map((line) => (
      <PlannedLineRow
        key={line.id}
        choice={choice}
        line={line}
        openDraftRef={openDraftRef}
        testID={`planned-line-${line.id}`}
        ticked={choice.isTicked(line) ? "all" : "none"}
        onToggle={() => choice.toggleLines([line])}
      />
    ));

  return (
    <View className="bg-surface/50">
      {rows(toBuy)}
      {inPantry.length > 0 ? (
        <View className="p-3">
          <GroceryLinesSection
            inset
            count={inPantryCount}
            testID={`planned-meal-pantry-${mealId}`}
            title={text("groceries.panel.inPantry")}
          >
            {rows(inPantry)}
          </GroceryLinesSection>
        </View>
      ) : null}
      {toBuy.length + inPantry.length === 0 ? (
        <Text className="text-muted px-4 py-3 text-base">
          {text("groceries.panel.noIngredients")}
        </Text>
      ) : null}
    </View>
  );
}

/** One meal: its tick, its name, day and slot, and its servings; a press on it opens it. */
function MealRow({
  meal,
  time,
  isUnreadable,
  choice,
  openDraftRef,
  onServings,
  onServingsChosen,
}: {
  meal: MealAhead;
  time: string;
  isUnreadable: boolean;
  choice: MealGroceriesChoice;
  openDraftRef: OpenDraft;
  onServings: (servings: number) => void;
  /** Their popover closed. */
  onServingsChosen: () => void;
}) {
  const text = useText();
  const muted = useTokenColor("muted");
  const [isOpen, setIsOpen] = useState(false);
  // None while its recipe loads or can't be read.
  const ticked = choice.mealStates.get(meal.id);
  const added = choice.isAdded(meal.id) ? text("groceries.plannedMeals.addedBefore") : null;
  const servings = isUnreadable ? null : `${text("groceries.panel.servings")}: ${meal.servings}`;
  const toggle = ticked ? () => setIsOpen(!isOpen) : undefined;

  return (
    <View>
      {/* Not one element for a screen reader: the tick, the meal and its servings are each reached. */}
      <Pressable
        accessible={false}
        className={GROCERY_LINE_ROW}
        disabled={!toggle}
        onPress={toggle}
      >
        <SliceHairline first={false} />
        {ticked ? (
          <RowTick
            label={meal.name}
            testID={`planned-meal-tick-${meal.id}`}
            ticked={ticked}
            onPress={() => choice.toggleMeal(meal.id)}
          />
        ) : isUnreadable ? (
          <Ionicons color={muted} name="alert-circle-outline" size={24} />
        ) : (
          <Skeleton className="size-6 rounded-full" />
        )}
        <View
          accessible
          accessibilityLabel={spokenLabel(meal.name, time, servings, added)}
          accessibilityRole={toggle ? "button" : undefined}
          accessibilityState={toggle ? { expanded: isOpen } : undefined}
          className="min-w-0 flex-1"
          testID={`planned-meal-${meal.id}`}
          onAccessibilityTap={toggle}
        >
          <Text
            className={`text-base ${isUnreadable ? "text-muted" : "text-foreground"}`}
            numberOfLines={2}
          >
            {meal.name}
          </Text>
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text className="text-muted text-sm">{time}</Text>
            {added ? <Pill size="row">{added}</Pill> : null}
          </View>
        </View>
        {isUnreadable ? null : (
          <ServingsPopover
            isDisabled={choice.isOffline}
            servings={meal.servings}
            testID={`planned-meal-servings-${meal.id}`}
            onChange={onServings}
            onClose={onServingsChosen}
          />
        )}
        {ticked ? <RowChevron isOpen={isOpen} /> : null}
      </Pressable>
      {isOpen && ticked ? (
        <OpenedMeal choice={choice} mealId={meal.id} openDraftRef={openDraftRef} />
      ) : null}
    </View>
  );
}

/** Add planned meals a meal at a time, each opening to its lines. */
export function ByMeal({
  meals,
  unreadable,
  timeOf,
  choice,
  openDraftRef,
  onServings,
  onServingsChosen,
}: {
  meals: MealAhead[];
  /** The meals whose recipe can't be read. */
  unreadable: ReadonlySet<string>;
  /** A meal's day and slot, or its day and what is said instead. */
  timeOf: (meal: MealAhead, instead?: string) => string;
  choice: MealGroceriesChoice;
  openDraftRef: OpenDraft;
  onServings: (mealId: string, servings: number) => void;
  onServingsChosen: () => void;
}) {
  const text = useText();
  const { mealCount } = choice;

  return (
    <GroceryLinesSection
      count={mealCount}
      testID="planned-meals"
      title={text("groceries.plannedMeals.meals")}
      toggleAll={
        mealCount.total > 0 ? { isAll: choice.isEveryMeal, onPress: choice.toggleMeals } : undefined
      }
    >
      {meals.map((meal) => {
        const isUnreadable = unreadable.has(meal.id);

        return (
          <MealRow
            key={meal.id}
            choice={choice}
            isUnreadable={isUnreadable}
            meal={meal}
            openDraftRef={openDraftRef}
            time={timeOf(
              meal,
              isUnreadable ? text("groceries.plannedMeals.unreadable") : undefined
            )}
            onServings={(servings) => onServings(meal.id, servings)}
            onServingsChosen={onServingsChosen}
          />
        );
      })}
    </GroceryLinesSection>
  );
}
