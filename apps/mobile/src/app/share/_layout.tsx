import React from "react";
import { HEADER_TITLE_STYLE } from "@/lib/header-title";
import { Stack } from "expo-router";

/** A Share Link's pages, opened from the link: the header floats over the photo or cover, as on a
 * recipe's and a cookbook's own page. */
export default function ShareLinkLayout() {
  return (
    <Stack
      screenOptions={{
        title: "",
        headerTransparent: true,
        headerShadowVisible: false,
        headerTitleStyle: HEADER_TITLE_STYLE,
      }}
    />
  );
}
