import React from "react";
import { Text, View } from "react-native";
import { AnimatedNumber } from "@/components/animated-number";
import { Stepper } from "@/components/stepper";
import { useIntl } from "react-intl";

/** A Planned Meal's servings stepper: whole, from one. */
export function MealServingsStepper({
  servings,
  testID,
  decreaseLabel,
  increaseLabel,
  onChange,
}: {
  servings: number;
  testID: string;
  decreaseLabel: string;
  increaseLabel: string;
  onChange: (servings: number) => void;
}) {
  return (
    <Stepper
      canDecrement={servings > 1}
      decreaseLabel={decreaseLabel}
      increaseLabel={increaseLabel}
      testID={testID}
      onDecrement={() => onChange(servings - 1)}
      onIncrement={() => onChange(servings + 1)}
    >
      <View className="min-w-8 items-center" testID={`${testID}-value`}>
        <AnimatedNumber
          className="text-foreground text-base font-semibold"
          value={String(servings)}
        />
      </View>
    </Stepper>
  );
}

/** The "Servings − 4 +" row of the planning and planned-item sheets; no stepper until they are known. */
export function MealServingsRow({
  servings,
  testID,
  onChange,
}: {
  servings: number | undefined;
  testID: string;
  onChange: (servings: number) => void;
}) {
  const intl = useIntl();

  return (
    <View className="min-h-11 flex-row items-center justify-between px-2">
      <Text className="text-foreground text-base font-semibold">
        {intl.formatMessage({ id: "groceries.panel.servings" })}
      </Text>
      {servings === undefined ? null : (
        <MealServingsStepper
          decreaseLabel={intl.formatMessage({ id: "recipes.detail.decreaseServings" })}
          increaseLabel={intl.formatMessage({ id: "recipes.detail.increaseServings" })}
          servings={servings}
          testID={testID}
          onChange={onChange}
        />
      )}
    </View>
  );
}
