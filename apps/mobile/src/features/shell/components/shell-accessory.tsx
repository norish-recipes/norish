import React from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { TimerCapsule } from "@/components/timer-capsule";
import {
  SPRING_FADE_IN,
  SPRING_FADE_OUT,
  SPRING_ZOOM_IN,
  SPRING_ZOOM_OUT,
} from "@/lib/motion/layout";

import type { AccessoryPlan } from "../utils/accessory-plan";
import { AccessoryAction } from "./accessory-action";

/** The accessory's row: the action, cross-fading when it changes, and the timer capsule springing in beside it. */
export function ShellAccessory({ plan: { add, capsule } }: { plan: AccessoryPlan }) {
  return (
    <View className="h-full flex-row items-center justify-center">
      {/* No layout transition: UIKit resizes and shifts the accessory as the bar minimises, and a
       * Reanimated transition replays that frame change on top of it, jumping the action. */}
      <View className="h-full flex-1">
        {/* Keyed by the action, the old one fades out over the new; Reduce Motion swaps them. */}
        {add ? (
          <Animated.View
            key={add.testID}
            entering={SPRING_FADE_IN}
            exiting={SPRING_FADE_OUT}
            style={StyleSheet.absoluteFill}
          >
            <AccessoryAction action={add} />
          </Animated.View>
        ) : null}
      </View>
      {capsule ? (
        <Animated.View entering={SPRING_ZOOM_IN} exiting={SPRING_ZOOM_OUT}>
          <TimerCapsule />
        </Animated.View>
      ) : null}
    </View>
  );
}
