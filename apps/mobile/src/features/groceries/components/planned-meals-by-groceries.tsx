import React, { useState } from "react";
import { Text, View } from "react-native";
import { GROCERY_LINE_ROW } from "@/components/grocery-line-row";
import { GroceryLinesSection } from "@/components/grocery-lines-section";
import { SheetInput } from "@/components/sheet-input";
import { SliceHairline } from "@/components/slice-row";
import { useText } from "@/lib/i18n/use-text";
import { spokenLabel } from "@/lib/spoken-label";
import { useIntl } from "react-intl";

import type { MealAhead } from "@norish/shared-react/calendar";
import type { FoodRow, MealGroceriesChoice, MealLine } from "@norish/shared-react/groceries";
import { useUnitFormatter } from "@norish/shared-react/recipes";

import type { OpenDraft } from "../hooks/use-line-draft";
import { useLineDraft } from "../hooks/use-line-draft";
import { PlannedLineRow } from "./planned-line-row";

/** What one meal needs of a food several use, written as its amount alone. */
function MealAmount({
  line,
  mealName,
  time,
  openDraftRef,
  onEdit,
}: {
  line: MealLine;
  mealName: string;
  time: string;
  openDraftRef: OpenDraft;
  onEdit: (text: string) => void;
}) {
  const intl = useIntl();
  const { formatSpacedAmountUnit } = useUnitFormatter(intl.locale);
  const shown = formatSpacedAmountUnit(line.amount, line.unit);
  const { draft, setDraft, submit } = useLineDraft(shown, openDraftRef, onEdit);

  return (
    <View className={GROCERY_LINE_ROW}>
      <SliceHairline first={false} />
      {/* Under the food's own name, past its tick. */}
      <View className="min-w-0 flex-1 pl-9">
        <Text className="text-foreground text-base" numberOfLines={2}>
          {mealName}
        </Text>
        <Text className="text-muted text-sm">{time}</Text>
      </View>
      <SheetInput
        accessibilityLabel={spokenLabel(line.name, mealName, time)}
        className="text-accent-text h-11 max-w-36 min-w-24 text-center"
        returnKeyType="done"
        selectTextOnFocus
        testID={`planned-amount-${line.id}`}
        value={draft ?? shown}
        onBlur={submit}
        onChangeText={setDraft}
      />
    </View>
  );
}

function FoodLines({
  food,
  meals,
  timeOf,
  choice,
  openDraftRef,
}: {
  food: FoodRow;
  meals: Map<string, MealAhead>;
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
  openDraftRef: OpenDraft;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [line] = food.lines;
  const isShared = food.lines.length > 1;

  if (!line) return null;

  return (
    <View>
      <PlannedLineRow
        choice={choice}
        detail={
          <View className="flex-row gap-1">
            <Text className="text-muted shrink text-sm" numberOfLines={1}>
              {meals.get(line.mealId)?.name}
            </Text>
            {food.mealIds.length > 1 ? (
              <Text className="text-muted text-sm">+{food.mealIds.length - 1}</Text>
            ) : null}
          </View>
        }
        expand={isShared ? { isOpen, onPress: () => setIsOpen(!isOpen) } : undefined}
        line={line}
        openDraftRef={openDraftRef}
        shown={food}
        spokenDetail={spokenLabel(...food.mealIds.map((id) => meals.get(id)?.name))}
        testID={`planned-food-${food.id}`}
        ticked={food.ticked}
        onToggle={() => choice.toggleLines(food.lines)}
      />
      {isOpen && isShared ? (
        <View className="bg-surface/50">
          {food.lines.map((own) => {
            const meal = meals.get(own.mealId);

            return meal ? (
              <MealAmount
                key={own.id}
                line={own}
                mealName={meal.name}
                openDraftRef={openDraftRef}
                time={timeOf(meal)}
                onEdit={(text) => choice.editAmount(own, text)}
              />
            ) : null;
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Add planned meals a food at a time, over every meal that uses it. */
export function ByGroceries({
  meals,
  timeOf,
  choice,
  openDraftRef,
}: {
  meals: MealAhead[];
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
  openDraftRef: OpenDraft;
}) {
  const text = useText();
  const mealOf = new Map(meals.map((meal) => [meal.id, meal]));
  const sections = [
    { ...choice.toBuy, title: text("groceries.panel.toBuy"), testID: "planned-to-buy" },
    { ...choice.inPantry, title: text("groceries.panel.inPantry"), testID: "planned-pantry" },
  ].filter((section) => section.foods.length > 0);

  if (sections.length === 0) {
    return (
      <Text className="text-muted py-10 text-center text-base">
        {text("groceries.panel.noIngredients")}
      </Text>
    );
  }

  return sections.map(({ foods, count, isAll, toggleAll, title, testID }) => (
    <GroceryLinesSection
      key={testID}
      count={count}
      testID={testID}
      title={title}
      toggleAll={{ isAll, onPress: toggleAll }}
    >
      {foods.map((food) => (
        <FoodLines
          key={food.id}
          choice={choice}
          food={food}
          meals={mealOf}
          openDraftRef={openDraftRef}
          timeOf={timeOf}
        />
      ))}
    </GroceryLinesSection>
  ));
}
