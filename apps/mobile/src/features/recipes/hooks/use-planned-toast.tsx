import type { ToastComponentProps } from "heroui-native";
import React, { useState } from "react";
import { AccessibilityInfo, Text } from "react-native";
import { MealServingsStepper } from "@/components/meal-servings";
import { AppToast } from "@/lib/platform/app-toast";
import { Toast, useToast } from "heroui-native";
import { useIntl } from "react-intl";

import type { RandomPlanned } from "@norish/shared-react/calendar";

type Labels = { servings: string; decrease: string; increase: string };

/** The − n + popover of a just-planned meal: a toast, so it sits above any sheet. */
function ToastServings({
  planned,
  labels,
  ...props
}: ToastComponentProps & { planned: RandomPlanned; labels: Labels }) {
  const [servings, setServings] = useState(planned.servings);

  return (
    <Toast
      {...props}
      background={null}
      className="bg-overlay min-h-[60px] flex-row items-center justify-between gap-3 rounded-[30px] py-2 pr-2 pl-5"
      placement="bottom"
      testID="planned-servings"
    >
      <Text className="text-foreground text-[15px] font-medium">{labels.servings}</Text>
      <MealServingsStepper
        decreaseLabel={labels.decrease}
        increaseLabel={labels.increase}
        servings={servings}
        testID="planned-servings-stepper"
        onChange={(next) => {
          setServings(next);
          planned.setServings(next);
        }}
      />
    </Toast>
  );
}

/** "<recipe> planned", its servings as the action; pressing them opens the − n + popover. */
export function usePlannedToast() {
  const intl = useIntl();
  const { toast } = useToast();

  return (planned: RandomPlanned) => {
    const title = intl.formatMessage(
      { id: "calendar.panel.recipePlanned" },
      { recipe: planned.name }
    );
    const labels = {
      servings: intl.formatMessage({ id: "groceries.panel.servings" }),
      decrease: intl.formatMessage({ id: "recipes.detail.decreaseServings" }),
      increase: intl.formatMessage({ id: "recipes.detail.increaseServings" }),
    };

    toast.show({
      duration: 8000,
      component: (props) => (
        <AppToast
          {...props}
          actionIcon="person"
          actionLabel={String(planned.servings)}
          actionSpoken={`${labels.servings}: ${planned.servings}`}
          title={title}
          onAction={() =>
            toast.show({
              duration: 10000,
              component: (next) => <ToastServings {...next} labels={labels} planned={planned} />,
            })
          }
        />
      ),
    });
    AccessibilityInfo.announceForAccessibility(title);
  };
}
