import React from "react";
import { FullScreenWindow } from "@/lib/window-layout";
import { Stack } from "expo-router";

/** Cook mode's own stack: a full-screen modal has no navigation bar of its own, and on the Duo its
 * Close and timer are bar items. Elsewhere the screen hides the bar. */
export function CookModeLayout() {
  return (
    <FullScreenWindow>
      <Stack screenOptions={{ headerShown: false }} />
    </FullScreenWindow>
  );
}
