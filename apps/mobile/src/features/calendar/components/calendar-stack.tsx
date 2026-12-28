import React from "react";
import { FIT_SHEET_OPTIONS, SEARCH_SHEET_OPTIONS, SHEET_OPTIONS } from "@/components/sheet-options";
import { useSheetExit } from "@/lib/after-sheet";
import { useSideBarScreens } from "@/lib/window-layout";
import { Stack } from "expo-router";

import { CalendarRangeProvider } from "@norish/shared-react/calendar";
import { useToday } from "@norish/shared-react/reader";

/** The Calendar tab's stack: the timeline, whose bar-item title hides on scroll, and the sheets over
 * it (planned item, add-to-day, Add to groceries, Add planned meals, Share), which read its range too. */
export function CalendarStack() {
  const sheetExit = useSheetExit();
  const sideBarScreens = useSideBarScreens();

  return (
    <CalendarRangeProvider today={useToday()}>
      <Stack
        screenOptions={{ headerShown: false, ...sideBarScreens.padded }}
        unstable_nativeProps={{ onFinishTransitioning: sheetExit }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="item" options={FIT_SHEET_OPTIONS} />
        <Stack.Screen name="plan-recipe" options={SEARCH_SHEET_OPTIONS} />
        <Stack.Screen name="add-to-groceries" options={SHEET_OPTIONS} />
        <Stack.Screen name="planned-meals" options={SHEET_OPTIONS} />
        <Stack.Screen name="share" options={SHEET_OPTIONS} />
      </Stack>
    </CalendarRangeProvider>
  );
}
