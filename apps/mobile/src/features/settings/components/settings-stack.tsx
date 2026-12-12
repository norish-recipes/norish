import React from "react";
import { View } from "react-native";
import {
  EDITOR_OPTIONS,
  FIT_SHEET_OPTIONS,
  FIXED_SHEET_OPTIONS,
  SEARCH_SHEET_OPTIONS,
  SHEET_OPTIONS,
} from "@/components/sheet-options";
import { HEADER_TITLE_STYLE } from "@/lib/header-title";
import { useSideBarScreens, useWindowLayout } from "@/lib/window-layout";
import { Stack } from "expo-router";

import { SettingsScreen } from "../screens/settings-screen";
import { SettingsWriteNotice } from "./settings-write-notice";

/** Settings' stack, pushed over the tabs: each page draws its own back header (`SettingsPage`).
 * Unfolded, the list is a left pane and the stack shows the picked page in the right column. */
export function SettingsStack() {
  const sideBarScreens = useSideBarScreens();
  const { unfolded, listPane } = useWindowLayout();

  return (
    <View className="bg-background flex-1 flex-row">
      <SettingsWriteNotice />
      {/* Always the same children, so folding never remounts the stack. */}
      {unfolded ? (
        <View style={{ width: listPane.width }}>
          <SettingsScreen pane />
        </View>
      ) : null}
      <View className="flex-1" style={unfolded ? { marginLeft: listPane.gap } : null}>
        <Stack
          screenOptions={{
            ...EDITOR_OPTIONS,
            headerTitleStyle: HEADER_TITLE_STYLE,
            // Unfolded, the list under a page is the left pane's.
            gestureEnabled: !unfolded,
            ...(unfolded && !listPane.pageBesideBar
              ? sideBarScreens.edgeToEdge
              : sideBarScreens.padded),
          }}
        >
          <Stack.Screen name="index" />
          {/* Unfolded, it takes over from the index screen drawing it, so nothing may move. */}
          <Stack.Screen name="profile" options={unfolded ? { animation: "none" } : undefined} />
          <Stack.Screen name="password" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="token-new" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="household-name" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="household-share-new" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="household-share" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="content-add" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="content-entry" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="ingredient" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="ingredient-add" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="ingredient-filters" options={SHEET_OPTIONS} />
          <Stack.Screen name="ingredient-changes" options={SEARCH_SHEET_OPTIONS} />
          <Stack.Screen name="content-uses" options={SEARCH_SHEET_OPTIONS} />
          <Stack.Screen name="api-key-new" options={FIXED_SHEET_OPTIONS} />
          <Stack.Screen name="api-key" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="share-link" options={FIT_SHEET_OPTIONS} />
          <Stack.Screen name="token" options={FIT_SHEET_OPTIONS} />
        </Stack>
      </View>
    </View>
  );
}
