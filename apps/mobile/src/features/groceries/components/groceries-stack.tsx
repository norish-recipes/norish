import React from "react";
import {
  FIT_SHEET_OPTIONS,
  SEARCH_SHEET_OPTIONS,
  SHEET_OPTIONS,
  VIEWER_OPTIONS,
} from "@/components/sheet-options";
import { useSideBarScreens } from "@/lib/window-layout";
import { Stack } from "expo-router";

/** The Groceries tab's stack: the page holding the list and the Pantry, and the sheets presented
 * over it. */
export function GroceriesStack() {
  const sideBarScreens = useSideBarScreens();

  return (
    <Stack screenOptions={{ headerShown: false, ...sideBarScreens.padded }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="add" options={FIT_SHEET_OPTIONS} />
      <Stack.Screen name="edit" options={FIT_SHEET_OPTIONS} />
      <Stack.Screen name="planned-meals" options={SHEET_OPTIONS} />
      <Stack.Screen name="stores" options={SEARCH_SHEET_OPTIONS} />
      <Stack.Screen name="pantry-add" options={SEARCH_SHEET_OPTIONS} />
      <Stack.Screen name="pantry-entry" options={FIT_SHEET_OPTIONS} />
      <Stack.Screen name="pantry-scan" options={VIEWER_OPTIONS} />
      <Stack.Screen name="food" options={FIT_SHEET_OPTIONS} />
    </Stack>
  );
}
