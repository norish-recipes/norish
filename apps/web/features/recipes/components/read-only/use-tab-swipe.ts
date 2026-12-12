"use client";

import type { PanInfo } from "motion/react";
import { useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { animate, useMotionValue } from "motion/react";

import type { RecipeTabKey } from "@norish/shared-react/recipes";

/** The room between a panel and its neighbour, matching the gap between cards. */
const GAP = 16;
/** How much of its width a slow drag has to cover, or how fast a flick has to be. */
const SWITCH_SHARE = 0.35;
const FLICK = 400;
/** The browser's own back and forward swipes start this close to the screen's edge. */
const EDGE = 24;
/** A finger that moved less than this is still a tap. */
const SLOP = 10;
const SPRING = { type: "spring", stiffness: 500, damping: 45 } as const;

/** The panel drawn beside the selected one: `side` is 1 on its right, -1 on its left. */
export type PeekedPanel = { key: RecipeTabKey; side: 1 | -1; top: number; offset: number };

function scrollsSideways(target: EventTarget | null, until: EventTarget | null): boolean {
  for (let node = target as Element | null; node && node !== until; node = node.parentElement) {
    if (node.scrollWidth <= node.clientWidth) continue;
    if (["auto", "scroll"].includes(getComputedStyle(node).overflowX)) return true;
  }

  return false;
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
  /** `onArrive` runs once the new tab is drawn, before it is painted. */
  select: (key: RecipeTabKey, onArrive?: () => void) => void;
  /** How far the page is scrolled past the switch's own place. */
  scrolledPast: () => number;
}) {
  const x = useMotionValue(0);
  const reduceMotion = usePrefersReducedMotion();
  const [peek, setPeek] = useState<PeekedPanel | null>(null);
  const swipeRef = useRef<{ area: HTMLElement; rtl: boolean; past: number } | null>(null);

  const neighbourOf = (offset: number, rtl: boolean) => {
    const side: 1 | -1 = offset < 0 ? 1 : -1;
    // Right to left, the next tab is the one on the left.
    const index = keys.indexOf(selected!) + ((side === 1) !== rtl ? 1 : -1);

    return { side, key: keys[index] };
  };

  const onPanStart = (event: PointerEvent, { offset }: PanInfo) => {
    swipeRef.current = null;
    const area = (event.target as Element).closest<HTMLElement>("[data-slot=tab-panels]");
    const start = event.clientX - offset.x;

    if (
      !area ||
      keys.length < 2 ||
      event.pointerType !== "touch" ||
      Math.abs(offset.y) >= Math.abs(offset.x) ||
      start < EDGE ||
      start > window.innerWidth - EDGE ||
      scrollsSideways(event.target, area)
    )
      return;

    x.jump(0);
    setPeek(null);
    swipeRef.current = {
      area,
      rtl: getComputedStyle(area).direction === "rtl",
      past: Math.max(0, scrolledPast()),
    };
  };

  const onPan = (event: PointerEvent, { offset }: PanInfo) => {
    if (!swipeRef.current) return;
    const { area, rtl, past } = swipeRef.current;

    // Capturing takes the release away from the row or button the drag started on.
    if (Math.abs(offset.x) > SLOP && !area.hasPointerCapture(event.pointerId)) {
      area.setPointerCapture(event.pointerId);
    }
    if (reduceMotion) return;

    const { side, key } = neighbourOf(offset.x, rtl);

    // Past the first or last tab the content only gives a little.
    x.set(key ? offset.x : offset.x * 0.2);
    setPeek(key ? { key, side, top: past, offset: side * (area.clientWidth - GAP) } : null);
  };

  const onPanEnd = (event: PointerEvent, { offset, velocity }: PanInfo) => {
    if (!swipeRef.current) return;
    const { area, rtl, past } = swipeRef.current;
    const { side, key } = neighbourOf(offset.x, rtl);
    const width = area.clientWidth - GAP * 2;
    const flicked = Math.abs(velocity.x) > FLICK && velocity.x * offset.x > 0;
    const switches =
      event.type !== "pointercancel" &&
      key !== undefined &&
      Math.abs(offset.x) > SLOP &&
      (flicked || Math.abs(offset.x) > width * SWITCH_SHARE);

    swipeRef.current = null;

    const settle = () =>
      animate(x, 0, { ...SPRING, velocity: velocity.x, onComplete: () => setPeek(null) });

    if (!switches) return settle();
    if (reduceMotion) return select(key);

    const travel = width + GAP;

    // The arriving panel takes the selected place, and the leaving one becomes its neighbour.
    setPeek({ key: selected!, side: side === 1 ? -1 : 1, top: -past, offset: -side * travel });
    select(key, () => {
      x.jump(x.get() + side * travel);
      settle();
    });
  };

  return { x, peek, handlers: { onPanStart, onPan, onPanEnd } };
}
