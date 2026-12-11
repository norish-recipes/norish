import type { PanGesture } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import { useEffect } from "react";
import { usePanGesture } from "react-native-gesture-handler";
import { cancelAnimation, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { settleTo } from "@/lib/motion/settle-to";

import {
  clampToReach,
  DRAG_DISTANCE,
  onStep,
  PEEK_MAX_HEIGHT,
  PEEK_SLOT,
  settleTarget,
  SHORT_PEEK_MAX_HEIGHT,
  SHORT_PEEK_SLOT,
  springStart,
  stepReach,
} from "../utils/cook-pager";

/** What the pan reads and writes, shared by the column's slots. */
export type StepPager = {
  position: SharedValue<number>;
  height: SharedValue<number>;
  scrollAt: SharedValue<number>;
  scrollMax: SharedValue<number>;
  /** The share of the peek slots the current step leaves them; see `stepRoom`. */
  room: SharedValue<number>;
  pan: PanGesture;
  /** The peek slots' heights, and the most a peek lays out. */
  topSlot: number;
  bottomSlot: number;
  /** The first step's top slot: none where steps are top-aligned, as no step comes before it. */
  firstTop: number;
  peekMaxHeight: number;
};

/** The column's `position`, fractional mid-page: a drag moves it, a release or step change springs
 * it. Under `reduceMotion` it holds and a release only decides the step. */
export function useStepPager({
  count,
  current,
  reduceMotion,
  peeks = { short: false, below: true },
  topAligned = false,
  onStepChange,
}: {
  count: number;
  current: number;
  reduceMotion: boolean;
  /** Short peek slots, and whether the next step peeks below. */
  peeks?: { short: boolean; below: boolean };
  topAligned?: boolean;
  onStepChange: (step: number) => void;
}): StepPager {
  const topSlot = peeks.short ? SHORT_PEEK_SLOT : PEEK_SLOT;
  const bottomSlot = peeks.below ? topSlot : 0;
  const firstTop = topAligned ? 0 : topSlot;
  const peekMaxHeight = peeks.short ? SHORT_PEEK_MAX_HEIGHT : PEEK_MAX_HEIGHT;
  const position = useSharedValue(current);
  // The step the last spring ran to, so a release's own step change doesn't restart it.
  const goal = useSharedValue(current);
  const height = useSharedValue(0);
  const scrollAt = useSharedValue(0);
  const scrollMax = useSharedValue(0);
  const room = useSharedValue(1);
  const dragStart = useSharedValue(0);
  // Where the drag has taken the column; `position` follows it unless `reduceMotion`.
  const dragged = useSharedValue(0);
  // The translation the drag started paging at; null while the step's text still scrolls.
  const pagingFrom = useSharedValue<number | null>(null);
  const reach = stepReach(current, count);

  useEffect(() => {
    scheduleOnUI(() => {
      "worklet";
      if (goal.get() === current) return;
      goal.set(current);
      position.set(springStart(position.get(), current));
      position.set(settleTo(current, { reduceMotion }));
    });
  }, [current, goal, position, reduceMotion]);

  // Claims the touch only once it drags, so a tap (a peek's press) never stops a spring.
  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    failOffsetX: [-20, 20],
    onActivate: (event) => {
      "worklet";
      cancelAnimation(position);
      dragStart.set(position.get());
      dragged.set(position.get());
      const startY = event.y - event.translationY;

      const share = room.get();
      const top = current === 0 ? firstTop : topSlot;

      pagingFrom.set(
        onStep(startY, height.get(), top * share, bottomSlot * share) ? null : event.translationY
      );
    },
    onUpdate: (event) => {
      "worklet";
      let from = pagingFrom.get();

      if (from === null) {
        const atEdge =
          event.translationY < 0 ? scrollAt.get() >= scrollMax.get() - 1 : scrollAt.get() <= 1;

        if (!atEdge) return;
        from = event.translationY;
        pagingFrom.set(from);
      }
      const next = dragStart.get() - (event.translationY - from) / DRAG_DISTANCE;

      dragged.set(clampToReach(next, reach));
      if (!reduceMotion) position.set(dragged.get());
    },
    onDeactivate: (event) => {
      "worklet";
      const velocity = pagingFrom.get() === null ? 0 : -event.velocityY / DRAG_DISTANCE;
      const target = settleTarget(dragged.get(), velocity, reach);

      if (target !== current) scheduleOnRN(onStepChange, target);
      if (reduceMotion) return;
      goal.set(target);
      position.set(settleTo(target, { reduceMotion, velocity }));
    },
  });

  return {
    position,
    height,
    scrollAt,
    scrollMax,
    room,
    pan,
    topSlot,
    bottomSlot,
    firstTop,
    peekMaxHeight,
  };
}
