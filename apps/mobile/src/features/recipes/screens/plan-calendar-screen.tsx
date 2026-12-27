import React, { useState } from "react";
import { MealServingsRow } from "@/components/meal-servings";
import { PlanDayList } from "@/components/plan-block";
import { Sheet } from "@/components/sheet";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import type { Slot } from "@norish/shared/contracts";
import { usePlanOnDay } from "@norish/shared-react/calendar";
import { wholeServings } from "@norish/shared-react/calendar/todays-meals";
import { useToday } from "@norish/shared-react/reader";
import { useRecipeQuery } from "@norish/shared-react/recipes";

import { usePlanExit } from "../hooks/use-plan-exit";

/**
 * Plan a recipe from the recipe: the plan block (day, slot, then every day's card), where Plan or
 * a day's "+" puts the recipe on the picked slot. The shared mutations queue in the Outbox offline.
 */
export function PlanCalendarScreen() {
  const intl = useIntl();
  const today = useToday();
  const {
    recipeId,
    name,
    servings: pageServings,
  } = useLocalSearchParams<{ recipeId: string; name?: string; servings?: string }>();
  const { recipe } = useRecipeQuery(recipeId);
  const [picked, setPicked] = useState<number>();
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState<Slot>("Dinner");
  const exit = usePlanExit();
  const plan = usePlanOnDay({ recipe: { id: recipeId }, close: exit });
  const asked = picked ?? (pageServings ? wholeServings(Number(pageServings)) : undefined);
  // The recipe's own are left unsaid, so the meal follows the recipe.
  const planOnDay = (day: string, on: Slot) =>
    plan(day, on, asked === recipe?.servings ? undefined : asked);

  return (
    <Sheet
      confirm={{
        label: intl.formatMessage({ id: "recipes.actions.plan" }),
        onPress: () => planOnDay(date, slot),
      }}
      name="plan"
      subtitle={name ?? ""}
      title={intl.formatMessage({ id: "calendar.panel.planThisRecipe" })}
    >
      <PlanDayList
        date={date}
        below={
          <MealServingsRow
            servings={asked ?? recipe?.servings ?? 1}
            testID="plan-servings"
            onChange={setPicked}
          />
        }
        name={name ?? ""}
        slot={slot}
        testID="plan"
        onAdd={(key) => planOnDay(key, slot)}
        onDateChange={setDate}
        onSlotChange={setSlot}
      />
    </Sheet>
  );
}
