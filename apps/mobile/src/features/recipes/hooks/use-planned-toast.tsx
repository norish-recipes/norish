import type { ToastComponentProps } from "heroui-native";
import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { MealServingsStepper } from "@/components/meal-servings";
import { useTokenColor } from "@/hooks/use-token-color";
import { AppToast } from "@/lib/platform/app-toast";
import { Button, useToast } from "heroui-native";
import { RawIntlProvider, useIntl } from "react-intl";

import type { RandomPlanned } from "@norish/shared-react/calendar";

/**
 * "<recipe> planned", its servings on a chip that opens the − n + popover above it. The toast
 * draws it: its window shows no SwiftUI, and an app popover would open underneath.
 */
function PlannedToast({
  planned,
  title,
  ...props
}: ToastComponentProps & { planned: RandomPlanned; title: string }) {
  const intl = useIntl();
  const foreground = useTokenColor("foreground");
  const [servings, setServings] = useState(planned.servings);
  const [open, setOpen] = useState(false);
  const label = intl.formatMessage({ id: "groceries.panel.servings" });
  const { hide, id } = props;

  // Stays while the popover is open; eight seconds once it shuts.
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => hide(id), 8000);

    return () => clearTimeout(timer);
  }, [open, hide, id]);

  return (
    <AppToast
      {...props}
      above={
        open ? (
          <View
            className="bg-overlay shadow-overlay flex-row items-center gap-3 rounded-full py-2 pr-2 pl-5"
            testID="planned-servings-popover"
          >
            <Text className="text-foreground text-[15px] font-medium">{label}</Text>
            <MealServingsStepper
              decreaseLabel={intl.formatMessage({ id: "recipes.detail.decreaseServings" })}
              increaseLabel={intl.formatMessage({ id: "recipes.detail.increaseServings" })}
              servings={servings}
              testID="planned-servings-stepper"
              onChange={(next) => {
                setServings(next);
                planned.setServings(next);
              }}
            />
          </View>
        ) : null
      }
      accessory={
        <Button
          accessibilityLabel={`${label}: ${servings}`}
          accessibilityState={{ expanded: open }}
          className="bg-default h-9 rounded-full px-3.5"
          hitSlop={{ top: 4, bottom: 4 }}
          testID="planned-servings"
          variant="ghost"
          onPress={() => setOpen((value) => !value)}
        >
          <Ionicons color={foreground} name="person" size={15} />
          <Button.Label className="text-foreground text-[15px] font-semibold">
            {servings}
          </Button.Label>
        </Button>
      }
      title={title}
    />
  );
}

export function usePlannedToast() {
  const intl = useIntl();
  const { toast } = useToast();

  return (planned: RandomPlanned) => {
    const title = intl.formatMessage(
      { id: "calendar.panel.recipePlanned" },
      { recipe: planned.name }
    );

    toast.show({
      duration: "persistent",
      // A toast draws outside the app's intl provider.
      component: (props) => (
        <RawIntlProvider value={intl}>
          <PlannedToast {...props} planned={planned} title={title} />
        </RawIntlProvider>
      ),
    });
    AccessibilityInfo.announceForAccessibility(title);
  };
}
