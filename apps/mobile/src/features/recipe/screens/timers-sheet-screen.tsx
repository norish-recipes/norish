import React from "react";
import { ScrollView, View } from "react-native";
import { Card } from "@/components/card";
import { Sheet, SheetScrollGuard } from "@/components/sheet";
import { openAfterSheet, useSheetPresenting } from "@/lib/after-sheet";
import { cookModeRoute } from "@/lib/tab-routes";
import { useWindowSize } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { AllTimers } from "../components/timer-list";

/** The most of the window the rows take before they scroll, as the shared sheets' first detent. */
const MAX_HEIGHT_SHARE = 0.62;

/** The capsule's sheet: every Recipe Timer on the device, as tall as its rows; a row opens cook mode on its step. */
export function TimersSheetScreen() {
  const intl = useIntl();
  const router = useRouter();
  const { height } = useWindowSize();

  const sheet = useSheetPresenting();

  return (
    <Sheet name="timers" title={intl.formatMessage({ id: "recipes.cookMode.timers" })}>
      <SheetScrollGuard />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        style={{ maxHeight: height * MAX_HEIGHT_SHARE }}
      >
        <View className="px-4 pb-4">
          <Card>
            <AllTimers
              onEmpty={() => router.back()}
              onOpen={(timer) => {
                const cook = cookModeRoute(timer.recipeId, timer.stepIndex);

                // UIKit cannot present cook mode while the sheet is still leaving. The anchor puts
                // the recipe under it, so cook mode presents over the recipe from any tab.
                openAfterSheet(sheet, () => router.push(cook, { withAnchor: true }));
              }}
            />
          </Card>
        </View>
      </ScrollView>
    </Sheet>
  );
}
