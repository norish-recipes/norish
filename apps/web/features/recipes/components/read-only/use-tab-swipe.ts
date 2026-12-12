"use client";

import type { PointerEvent, TouchEvent } from "react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { animate, useMotionValue } from "motion/react";

import type { RecipeTabKey } from "@norish/shared-react/recipes";

/** The room between a panel and its neighbour, matching the gap between cards. */
const GAP = 16;
/** How much of its width a slow drag has to cover, or how fast a flick has to be. */
const SWITCH_SHARE = 0.35;
const FLICK = 400;
/** How much of a drag past the first or last tab the content gives. */
const END_GIVE = 0.2;
/** The browser's own back and forward swipes start this close to the screen's edge. */
const EDGE = 24;
/** A finger that moved less than this is still a tap. */
const SLOP = 10;
/** A finger's speed is read over its last moments; a flick shorter than a frame counts as one. */
const SPEED_WINDOW_MS = 100;
const FRAME_MS = 16;
const SPRING = { type: "spring", stiffness: 500, damping: 45 } as const;

/** The panel drawn beside the selected one: `side` is 1 on its right, -1 on its left. */
export type PeekedPanel = { key: RecipeTabKey; side: 1 | -1; top: number; offset: number };

type Moment = { x: number; time: number };
/** The finger on the panels. It swipes while `active` and `dragged`, until it lifts. */
type Touch = {
  id: number;
  target: EventTarget;
  y: number;
  moments: [Moment, ...Moment[]];
  active: boolean;
  dragged: boolean;
  area: HTMLElement;
  rtl: boolean;
  past: number;
};

function scrollsSideways(target: EventTarget | null, until: EventTarget | null): boolean {
  for (let node = target as Element | null; node && node !== until; node = node.parentElement) {
    if (node.scrollWidth <= node.clientWidth) continue;
    if (["auto", "scroll"].includes(getComputedStyle(node).overflowX)) return true;
  }

  return false;
}

/** Ends the finger's swipe, however it ends. True when it had dragged the panels. */
function letGo(touch: Touch | null): boolean {
  if (!touch?.active) return false;
  touch.active = false;
  // The browser may have taken the finger already, and releasing that one throws.
  if (touch.area.hasPointerCapture(touch.id)) touch.area.releasePointerCapture(touch.id);

  return touch.dragged;
}

type Place = { keys: RecipeTabKey[]; selected: RecipeTabKey | undefined; rtl: boolean };

/** The tab a drag of `offset` uncovers, if there is one on that side. */
function neighbourOf(offset: number, { keys, selected, rtl }: Place) {
  const side: 1 | -1 = offset < 0 ? 1 : -1;
  // Right to left, the next tab is the one on the left.
  const index = keys.indexOf(selected!) + ((side === 1) !== rtl ? 1 : -1);

  return { side, key: keys[index] };
}

/** The tab a swipe ends on: the neighbour after a flick or a long enough drag, or none. */
export function swipedTo({
  offset,
  velocity,
  width,
  ...place
}: Place & { offset: number; velocity: number; width: number }): RecipeTabKey | undefined {
  const flicked = Math.abs(velocity) > FLICK && velocity * offset > 0;
  const far = Math.abs(offset) > width * SWITCH_SHARE;

  return Math.abs(offset) > SLOP && (flicked || far) ? neighbourOf(offset, place).key : undefined;
}

/** Pixels per second over the finger's last moments. */
function velocityOf(moments: Moment[], now: Moment): number {
  const from = moments.find(({ time }) => now.time - time <= SPEED_WINDOW_MS) ?? now;

  return ((now.x - from.x) / Math.max(now.time - from.time, FRAME_MS)) * 1000;
}

/** Swiping by touch between neighbouring tabs: the panels follow the finger along `x`. */
export function useTabSwipe({
  keys,
  selected,
  select,
  scrolledPast,
}: {
  keys: RecipeTabKey[];
  selected: RecipeTabKey | undefined;
  select: (key: RecipeTabKey) => void;
  /** How far the page is scrolled past the switch's own place. */
  scrolledPast: () => number;
}) {
  const x = useMotionValue(0);
  const reduceMotion = usePrefersReducedMotion();
  const [peek, setPeek] = useState<PeekedPanel | null>(null);
  const touchRef = useRef<Touch | null>(null);
  const arriveRef = useRef<(() => void) | null>(null);

  const settle = (velocity: number) => {
    animate(x, 0, { ...SPRING, velocity, onComplete: () => setPeek(null) });
  };

  const springBack = () => {
    if (letGo(touchRef.current)) settle(0);
  };

  const onVisibilityChange = useEffectEvent(() => {
    if (document.visibilityState === "hidden") springBack();
  });

  useEffect(() => {
    const listener = () => onVisibilityChange();

    document.addEventListener("visibilitychange", listener);

    return () => document.removeEventListener("visibilitychange", listener);
  }, []);

  useLayoutEffect(() => {
    const arrive = arriveRef.current;

    arriveRef.current = null;
    if (arrive) return arrive();

    // Picked some other way: a drag still under way ends here, and the new panel is at rest.
    letGo(touchRef.current);
    x.jump(0);
    setPeek(null);
  }, [selected, x]);

  /** The swiping finger, when the event is its own. */
  const touchOf = (event: PointerEvent) => {
    const touch = touchRef.current;

    return touch?.active && touch.id === event.pointerId ? touch : null;
  };

  const onPointerDownCapture = (event: PointerEvent<HTMLElement>) => {
    const area = event.currentTarget;

    // React also sends what happens in a menu opened from here.
    if (event.pointerType !== "touch" || !area.contains(event.target as Node)) return;
    if (!event.isPrimary) {
      // A second finger before the first has dragged starts a pinch.
      if (!touchRef.current?.dragged) letGo(touchRef.current);

      return;
    }

    springBack();
    touchRef.current = {
      id: event.pointerId,
      target: event.target,
      y: event.clientY,
      moments: [{ x: event.clientX, time: event.timeStamp }],
      active: keys.length > 1 && event.clientX >= EDGE && event.clientX <= window.innerWidth - EDGE,
      dragged: false,
      area,
      rtl: false,
      past: 0,
    };
  };

  const onPointerMoveCapture = (event: PointerEvent) => {
    const touch = touchOf(event);

    if (!touch) return;
    const { area, moments } = touch;
    const offset = event.clientX - moments[0].x;

    if (!touch.dragged) {
      const down = Math.abs(event.clientY - touch.y);

      if (Math.max(Math.abs(offset), down) <= SLOP) return;
      if (down >= Math.abs(offset) || scrollsSideways(touch.target, area)) {
        letGo(touch);

        return;
      }
      // Capturing takes the release away from the row or button the drag started on.
      area.setPointerCapture(touch.id);
      touch.dragged = true;
      touch.rtl = getComputedStyle(area).direction === "rtl";
      touch.past = Math.max(0, scrolledPast());
      x.jump(0);
    }
    moments.push({ x: event.clientX, time: event.timeStamp });
    if (reduceMotion) return;

    const { side, key } = neighbourOf(offset, { keys, selected, rtl: touch.rtl });
    // Less the slop, so the content doesn't jump to the finger as the drag starts.
    const drawn = -side * Math.max(0, Math.abs(offset) - SLOP);

    x.set(key ? drawn : drawn * END_GIVE);
    setPeek(key ? { key, side, top: touch.past, offset: side * (area.clientWidth - GAP) } : null);
  };

  const onPointerUpCapture = (event: PointerEvent) => {
    const touch = touchOf(event);

    if (!touch || !letGo(touch)) return;

    const { moments, area, rtl, past } = touch;
    const offset = event.clientX - moments[0].x;
    const velocity = velocityOf(moments, { x: event.clientX, time: event.timeStamp });
    const width = area.clientWidth - GAP * 2;
    const key = swipedTo({ keys, selected, rtl, offset, velocity, width });

    if (!key) return settle(velocity);
    if (reduceMotion) return select(key);

    const side = offset < 0 ? 1 : -1;
    const travel = width + GAP;

    // The arriving panel takes the selected place, and the leaving one becomes its neighbour.
    setPeek({ key: selected!, side: side === 1 ? -1 : 1, top: -past, offset: -side * travel });
    arriveRef.current = () => {
      x.jump(x.get() + side * travel);
      settle(velocity);
    };
    select(key);
  };

  const onPointerCancelCapture = (event: PointerEvent) => {
    if (touchOf(event)) springBack();
  };

  // What the drag started on loses the finger too, to the panels.
  const onLostPointerCaptureCapture = (event: PointerEvent) => {
    if (event.target === event.currentTarget) onPointerCancelCapture(event);
  };

  // The browser's own slop is wider, so it may still call a short drag a tap.
  const onTouchEndCapture = (event: TouchEvent) => {
    if (touchRef.current?.dragged && event.cancelable) event.preventDefault();
  };

  return {
    x,
    peek,
    handlers: {
      onPointerDownCapture,
      onPointerMoveCapture,
      onPointerUpCapture,
      onPointerCancelCapture,
      onLostPointerCaptureCapture,
      onTouchEndCapture,
    },
  };
}
