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
import type { MealGroceriesChoice, MealLine, PlannedFood } from "@norish/shared-react/groceries";
import { groceriesSections, useLineDraft } from "@norish/shared-react/groceries";
import { useUnitFormatter } from "@norish/shared-react/recipes";

import { PlannedLineRow } from "./planned-line-row";

/** What one meal needs of a food several use, written as its amount alone. */
function MealAmount({
  line,
  mealName,
  time,
  choice,
}: {
  line: MealLine;
  mealName: string;
  time: string;
  choice: MealGroceriesChoice;
}) {
  const intl = useIntl();
  const { formatSpacedAmountUnit } = useUnitFormatter(intl.locale);
  const shown = formatSpacedAmountUnit(line.amount, line.unit);
  const { draft, write, submit } = useLineDraft(
    line.id,
    shown,
    choice.editAmount,
    choice.openLineRef
  );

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
        onChangeText={write}
      />
    </View>
  );
}

function FoodLines({
  food,
  timeOf,
  choice,
}: {
  food: PlannedFood<MealAhead>;
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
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
              {food.mealNames[0]}
            </Text>
            {food.moreMeals ? <Text className="text-muted text-sm">{food.moreMeals}</Text> : null}
          </View>
        }
        expand={isShared ? { isOpen, onPress: () => setIsOpen(!isOpen) } : undefined}
        line={line}
        shown={food}
        spokenDetail={spokenLabel(...food.mealNames)}
        testID={`planned-food-${food.id}`}
        ticked={food.ticked}
        onToggle={() => choice.toggleLines(food.lines)}
      />
      {isOpen && isShared ? (
        <View className="bg-surface/50">
          {food.uses.map(({ line: own, meal }) => (
            <MealAmount
              key={own.id}
              choice={choice}
              line={own}
              mealName={meal.name}
              time={timeOf(meal)}
            />
          ))}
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
}: {
  meals: MealAhead[];
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
}) {
  const text = useText();
  const sections = groceriesSections(choice, meals);

  if (sections.length === 0) {
    return (
      <Text className="text-muted py-10 text-center text-base">
        {text("groceries.panel.noIngredients")}
      </Text>
    );
  }

  return sections.map(({ key, foods, count, isAll, toggleAll }) => (
    <GroceryLinesSection
      key={key}
      count={count}
      testID={key === "toBuy" ? "planned-to-buy" : "planned-pantry"}
      title={text(`groceries.panel.${key}`)}
      toggleAll={{ isAll, onPress: toggleAll }}
    >
      {foods.map((food) => (
        <FoodLines key={food.id} choice={choice} food={food} timeOf={timeOf} />
      ))}
    </GroceryLinesSection>
  ));
}
