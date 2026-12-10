import type { HeaderItem } from "@/lib/header-item";
import type { DerivedValue } from "react-native-reanimated";
import React from "react";
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from "react-native-reanimated";
import { AccountMenu } from "@/components/account-menu";
import { PageActionBarItem, useTimerBarItems } from "@/components/side-bar-items";
import { Stack } from "expo-router";

/** How far the list scrolls before the title has faded out under the soft top edge. */
const TITLE_FADE = 28;

/** How far the list scrolls before it counts as scrolled, for what changes at rest and away. */
export const SCROLLED_PAST = 8;

/** A tab root's title, left on the bar's line, fading up with the list's `offset`; its items sit
 * beside the avatar menu, last, and on a side-bar window the timer and the page action join them. `drawsTitle` false keeps the title for VoiceOver alone. */
export function TabRootHeader({
  title,
  items = [],
  offset,
  drawsTitle = true,
}: {
  title: string;
  items?: HeaderItem[];
  offset: DerivedValue<number>;
  drawsTitle?: boolean;
}) {
  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(offset.value, [0, TITLE_FADE], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: -Math.max(0, offset.value) }],
  }));
  const timer = useTimerBarItems();

  return (
    <>
      <PageActionBarItem />
      <Stack.Screen
        options={{
          title,
          headerShown: true,
          headerBackVisible: false,
          headerTransparent: true,
          headerShadowVisible: false,
          scrollEdgeEffects: { top: "soft" },
          // The native title stays for VoiceOver, which skips the drawn one as it fades out.
          headerTitleStyle: { color: "transparent" },
          unstable_headerLeftItems: () =>
            drawsTitle
              ? [
                  {
                    type: "custom",
                    element: (
                      <Animated.Text
                        accessibilityElementsHidden
                        accessible={false}
                        className="text-foreground text-[34px] font-semibold"
                        style={titleStyle}
                      >
                        {title}
                      </Animated.Text>
                    ),
                    hidesSharedBackground: true,
                  },
                ]
              : [],
          unstable_headerRightItems: () => [
            ...items,
            { type: "custom", element: <AccountMenu />, hidesSharedBackground: true },
            ...timer,
          ],
        }}
      />
    </>
  );
}
