import React from "react";
import { Stack } from "expo-router";

/** Cook mode's own stack: a full-screen modal has no navigation bar of its own, and on the Duo its
 * Close and timer are bar items. Elsewhere the screen hides the bar. */
export function CookModeLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
