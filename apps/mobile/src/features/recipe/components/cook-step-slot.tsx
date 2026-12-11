import React from "react";
import { View } from "react-native";
import {
  InterceptingGestureDetector,
  Pressable,
  useNativeGesture,
  VirtualGestureDetector,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import { PlainEdgesMarker } from "@/components/tab-list-marker";
import { timedTo } from "@/lib/motion/timed";
import { useCookLayout } from "@/lib/window-layout";
import { useIntl } from "react-intl";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";

import type { StepPager } from "../hooks/use-step-pager";
import { slotPose, stepRoom } from "../utils/cook-pager";
import { PeekBody, StepBody } from "./cook-step-body";

/** One step, posed by its distance from the pager's position: full in the middle or as its
 * peek. Keyed by step, so a step change moves no slot. */
export function StepSlot({
  step,
  index,
  current,
  pager,
  onPeekPress,
}: {
  step: ResolvedCookingModeStep;
  index: number;
  current: number;
  pager: StepPager;
  onPeekPress: () => void;
}) {
  const intl = useIntl();
  // Unfolded or half open the step starts at the column's top, under its previous step's peek.
  const { unfolded, cookSplit } = useCookLayout();
  const side = index - current;
  const isCurrent = side === 0;
  const isPeek = side === -1 || (side === 1 && pager.bottomSlot > 0);
  const peekHeight = useSharedValue(0);
  const viewport = useSharedValue(0);
  const content = useSharedValue(0);
  const stepHeight = useSharedValue(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollAt = useScrollOffset(scrollRef);
  // The step's scroll and the column's pan run together; the pan pages only from a scroll edge.
  const scroll = useNativeGesture({ simultaneousWith: pager.pan });
  const pose = useDerivedValue(() =>
    slotPose(
      index - pager.position.get(),
      pager.height.get(),
      peekHeight.get(),
      pager.topSlot,
      pager.bottomSlot,
      pager.room.get()
    )
  );
  const topSlot = index === 0 ? pager.firstTop : pager.topSlot;
  const clipStyle = useAnimatedStyle(() => ({
    top: topSlot * pager.room.get(),
    bottom: pager.bottomSlot * pager.room.get(),
  }));
  const fullStyle = useAnimatedStyle(() => {
    const { y, scale, fullOpacity } = pose.get();

    return { opacity: fullOpacity, transform: [{ translateY: y }, { scale }] };
  });
  const peekStyle = useAnimatedStyle(() => {
    const { y, scale, peekOpacity } = pose.get();
    const centred = (pager.height.get() - peekHeight.get()) / 2;

    return { opacity: peekOpacity, transform: [{ translateY: centred + y }, { scale }] };
  });

  useAnimatedReaction(
    () =>
      isCurrent ? { at: scrollAt.get(), max: Math.max(0, content.get() - viewport.get()) } : null,
    (edge) => {
      if (!edge) return;
      pager.scrollAt.set(edge.at);
      pager.scrollMax.set(edge.max);
    }
  );

  // The current step is drawn whole: the peeks give way as it grows and come back as it shrinks.
  useAnimatedReaction(
    () =>
      isCurrent ? stepRoom(pager.height.get(), stepHeight.get(), topSlot, pager.bottomSlot) : null,
    (room, previous) => {
      if (room !== null && room !== previous) pager.room.set(timedTo(room, 200));
    }
  );

  return (
    <View className="absolute inset-0" style={{ pointerEvents: "box-none" }}>
      <Animated.View
        className="absolute inset-x-0 overflow-hidden"
        style={[{ pointerEvents: isCurrent ? "box-none" : "none" }, clipStyle]}
      >
        <Animated.View
          accessibilityElementsHidden={!isCurrent}
          className="flex-1"
          importantForAccessibility={isCurrent ? "auto" : "no-hide-descendants"}
          style={[{ transformOrigin: "left center" }, fullStyle]}
          testID={isCurrent ? "cook-step" : undefined}
        >
          {/* The marker must be the scroll view's parent; a virtual detector adds no view between. */}
          <InterceptingGestureDetector>
            <PlainEdgesMarker>
              <VirtualGestureDetector gesture={scroll}>
                <Animated.ScrollView
                  ref={scrollRef}
                  bounces={false}
                  contentContainerClassName={cookSplit ? "grow" : "grow justify-center"}
                  scrollEnabled={isCurrent}
                  showsVerticalScrollIndicator={false}
                  onContentSizeChange={(_, height) => content.set(height)}
                  onLayout={(event) => viewport.set(event.nativeEvent.layout.height)}
                >
                  {/* Its own height, which the grown content container would hide. Unfolded, step 1's
                      text rises over its top padding to the column's 22 pt line. */}
                  <View
                    className={unfolded && index === 0 ? "-mt-1.5" : undefined}
                    onLayout={(event) => stepHeight.set(event.nativeEvent.layout.height)}
                  >
                    <StepBody step={step} />
                  </View>
                </Animated.ScrollView>
              </VirtualGestureDetector>
            </PlainEdgesMarker>
          </InterceptingGestureDetector>
        </Animated.View>
      </Animated.View>
      <Animated.View
        accessibilityElementsHidden={!isPeek}
        className="absolute inset-x-0 top-0"
        importantForAccessibility={isPeek ? "auto" : "no-hide-descendants"}
        style={[
          {
            maxHeight: pager.peekMaxHeight,
            overflow: "hidden",
            transformOrigin: "left center",
            pointerEvents: isPeek ? "auto" : "none",
          },
          peekStyle,
        ]}
        onLayout={(event) => peekHeight.set(event.nativeEvent.layout.height)}
      >
        {/* Gesture handler's Pressable hit-tests natively; RN's checks a layout without the pose. */}
        <Pressable
          accessibilityLabel={intl.formatMessage(
            { id: "recipes.cookMode.stepLabel" },
            { number: step.stepNumber }
          )}
          accessibilityRole="button"
          testID={isPeek ? `cook-peek-${side < 0 ? "top" : "bottom"}` : undefined}
          onPress={onPeekPress}
        >
          <PeekBody step={step} />
        </Pressable>
      </Animated.View>
    </View>
  );
}
