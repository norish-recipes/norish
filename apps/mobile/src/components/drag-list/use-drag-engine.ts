import type { FlatList, View } from "react-native";
import type Animated from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import { useEffect, useEffectEvent, useRef } from "react";
import {
  measure,
  scrollTo,
  useAnimatedRef,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { lightImpact } from "@/lib/haptics";
import { EASE_OUT } from "@/lib/motion/ease";
import { timedTo } from "@/lib/motion/timed";

import type { Box, Cross, Place, Slot, Span, Target } from "./drop-target";
import { columnAt, inColumn, landingTop, placeAt, sectionBox, targetAt } from "./drop-target";

/** The band at either end of the visible list that scrolls it, and the speed at its far edge. */
const EDGE = 80;
const EDGE_SPEED = 900;
/** How long the lifted card takes to settle where it lands; the rows are done making room by then. */
const SETTLE_MS = 180;

/** How long the rows, and the section's outline, take to make room. */
export const SHIFT_MS = 150;

/** The lifted row: where its cell was, and where the list's content started on screen then. */
type Lift = Span & { key: string; origin: number; x: number; width: number };
/** The rows a drag counts in, with each one's section; in columns, its page and column too. */
export type Order = {
  key: string;
  heading: boolean;
  section: string | null;
  page?: string;
  column?: number;
}[];

/** The two columns' places across the list from its start edge, as every `x` here counts, and their
 * pages' keys top to bottom. */
export type Columns = { sides: { x: number; width: number }[]; pages: string[] };

/** The page a `nested` list sits in, which it scrolls and holds still while a row is carried. */
export type Page = {
  ref: ReturnType<typeof useAnimatedRef<Animated.ScrollView>>;
  offset: SharedValue<number>;
  contentHeight: SharedValue<number>;
  setLocked: (locked: boolean) => void;
};

/** What the drag tells React, on the JS thread: `placed` is where the rows make room for the held
 * row. `rule` gives where a drop lands by a rule. */
type Events = {
  lifted: (key: string) => void;
  placed: (place: Place | null) => void;
  finished: (key: string, gap: number | null) => void;
  rule?: (key: string, gap: number) => number | null;
};

const samePlace = (a: Place | null, b: Place | null) => {
  "worklet";

  return (
    a === b ||
    (!!a &&
      !!b &&
      a.gap === b.gap &&
      a.from === b.from &&
      a.offset === b.offset &&
      a.cross?.dx === b.cross?.dx)
  );
};

const sameBox = (a: Box | null, b: Box | null) => {
  "worklet";

  return (
    a === b ||
    (!!a && !!b && a.top === b.top && a.height === b.height && a.x === b.x && a.width === b.width)
  );
};

/** The drag on the UI thread: the lift, the frame loop that carries the card and auto-scrolls,
 * and the settle before a drop commits. `insets` are the bars over the list's ends. */
export function useDragEngine({
  order,
  columns,
  page,
  insets,
  events,
}: {
  order: Order;
  columns: Columns | null;
  page: Page | null;
  insets: { top: number; bottom: number };
  events: Events;
}) {
  const listRef = useAnimatedRef<FlatList>();
  const layerRef = useAnimatedRef<View>();
  const cells = useSharedValue<Record<string, Box>>({});
  const cards = useSharedValue<Record<string, Box>>({});
  const rowsNow = useSharedValue<Order>([]);
  const columnsNow = useSharedValue<Columns | null>(null);
  // Each row's column, listed here: React Compiler moves a worklet's own arrows out of it.
  const columnsOfRows = useSharedValue<number[]>([]);
  // Each page's frame in the content, by key.
  const pages = useSharedValue<Record<string, Box>>({});
  const lift = useSharedValue<Lift | null>(null);
  const dragging = useSharedValue(false);
  // How far the finger has moved since the lift; a sheet's gestures count from its own top.
  const travel = useSharedValue(0);
  const travelX = useSharedValue(0);
  const cardLeft = useSharedValue(0);
  const cardWidth = useSharedValue(0);
  // The column the row lands in.
  const landColumn = useSharedValue(0);
  const cardTop = useSharedValue(0);
  const cardOpacity = useSharedValue(1);
  const target = useSharedValue<Target | null>(null);
  // The gap the finger last pointed at, the gap the rows make room at (a rule's answer to it), and
  // where they make room.
  const aimed = useSharedValue<number | null>(null);
  const landGap = useSharedValue<number | null>(null);
  const place = useSharedValue<Place | null>(null);
  // The section's outline: where it is headed, and its animated top and height.
  const outline = useSharedValue<Box | null>(null);
  const outlineTop = useSharedValue(0);
  const outlineHeight = useSharedValue(0);
  // The section the card was last over, which a haptic marks leaving.
  const overSection = useSharedValue<string | null>(null);
  const contentHeight = useSharedValue(0);
  const ruled = events.rule !== undefined;

  useEffect(() => {
    rowsNow.set(order);
    columnsNow.set(columns);
    columnsOfRows.set(order.map((row) => row.column ?? 0));
  });

  // The worklets reach React through the latest render's events, as they are kept.
  const eventsRef = useRef<Events>(events);
  const onLifted = (key: string) => eventsRef.current.lifted(key);
  const onPlaced = (at: Place | null) => eventsRef.current.placed(at);
  const onFinished = (key: string, gap: number | null) => eventsRef.current.finished(key, gap);

  const slotsNow = () => {
    "worklet";
    const laid = cells.get();
    const drawn = cards.get();

    const sides = columnsNow.get()?.sides;
    const tops = pages.get();

    return rowsNow.get().map(({ key, heading, section, page: on, column }): Slot => {
      const cell = laid[key];
      // A row in a page not measured yet has no place in the content.
      const pageTop = on === undefined ? 0 : tops[on]?.top;

      if (!cell || pageTop === undefined) return null;
      const card = drawn[key] ?? { ...cell, top: 0 };
      const x = sides && column !== undefined ? sides[column % 2]!.x : 0;

      return {
        top: cell.top + pageTop,
        height: cell.height,
        heading,
        section,
        card: x ? { ...card, x: card.x + x } : card,
      };
    });
  };

  /** The row's index in the rows the drag counts in; the UI thread's index can be a render old. */
  const indexOf = (key: string) => {
    "worklet";
    const all = rowsNow.get();

    for (let index = 0; index < all.length; index++) if (all[index]!.key === key) return index;

    return -1;
  };

  const columnOf = (index: number) => {
    "worklet";

    return rowsNow.get()[index]?.column ?? 0;
  };

  /** Where a row from `from` goes across when it lands in `column`; undefined in its own. */
  const crossTo = (from: number, column: number): Cross | undefined => {
    "worklet";
    const sides = columnsNow.get()?.sides;
    const home = columnOf(from);

    if (!sides || column === home) return;
    const all = columnsOfRows.get();
    const to = sides[column % 2]!;

    return {
      dx: to.x - sides[home % 2]!.x,
      width: to.width,
      fromEnd: all.lastIndexOf(home) + 1,
      toEnd: all.lastIndexOf(column) + 1,
    };
  };

  /** The slots a row bound for `column` lands among. */
  const slotsIn = (slots: Slot[], column: number) => {
    "worklet";

    return columnsNow.get() ? inColumn(slots, columnsOfRows.get(), column) : slots;
  };

  const start = (key: string) => {
    "worklet";
    const content = measure(layerRef);
    const cell = cells.get()[key];

    if (lift.get() || !content || !cell) return;
    const from = indexOf(key);
    const slot = slotsNow()[from];
    const side = columnsNow.get()?.sides[columnOf(from) % 2];

    if (!slot) return;
    const { top, height } = slot;
    const x = side?.x ?? 0;
    const width = side?.width ?? 0;

    lift.set({ key, top, height, x, width, origin: content.pageY });
    dragging.set(true);
    travel.set(0);
    travelX.set(0);
    cardLeft.set(x);
    cardWidth.set(width);
    landColumn.set(columnOf(from));
    cardTop.set(top);
    cardOpacity.set(1);
    target.set(null);
    aimed.set(null);
    landGap.set(null);
    place.set(null);
    outline.set(null);
    overSection.set(rowsNow.get()[from]?.section ?? null);
    scheduleOnRN(onLifted, key);
  };

  /** Tells React where the rows make room, when that changed. */
  const placeRows = (at: Place | null) => {
    "worklet";
    if (samePlace(at, place.get())) return;
    place.set(at);
    scheduleOnRN(onPlaced, at);
  };

  // Once shown, the outline slides with the rows; it appears where it is.
  const drawOutline = (box: Box | null) => {
    "worklet";
    const was = outline.get();

    if (sameBox(box, was)) return;
    outline.set(box);
    if (!box) return;
    outlineTop.set(was ? timedTo(box.top, SHIFT_MS, { easing: EASE_OUT }) : box.top);
    outlineHeight.set(was ? timedTo(box.height, SHIFT_MS, { easing: EASE_OUT }) : box.height);
  };

  // A rule's answer for the gap the finger still points at.
  const aimRuled = (key: string, gap: number, landed: number | null) => {
    "worklet";
    if (lift.get()?.key !== key || aimed.get() !== gap) return;
    landGap.set(landed);
    // A rule's gap sits under a row of the section it lands in.
    if (landed !== null) landColumn.set(columnOf(landed - 1));
  };

  const onAim = (key: string, gap: number) =>
    scheduleOnUI(aimRuled, key, gap, eventsRef.current.rule?.(key, gap) ?? null);

  // Another finger's row is not the one carried.
  const move = (key: string, x: number, y: number) => {
    "worklet";
    if (lift.get()?.key !== key) return;
    travelX.set(x);
    travel.set(y);
  };

  // The card slides to where the row lands, or back to its place, then the drop commits.
  const settle = (key: string, gap: number | null, column: number) => {
    "worklet";
    const carried = lift.get();

    if (carried?.key !== key) return;
    const done = () => {
      "worklet";
      lift.set(null);
      scheduleOnRN(onFinished, key, gap);
    };

    const from = indexOf(key);
    const to = gap === null ? columnOf(from) : column;
    const slots = slotsIn(slotsNow(), to);
    const cross = crossTo(from, to);
    const top = landingTop(slots, gap, from, carried, cross);

    // The rows make room where it lands, or close up again, while the card settles.
    placeRows(placeAt(slots, gap, from, carried, cross));
    if (carried.width) {
      cardLeft.set(timedTo(carried.x + (cross?.dx ?? 0), SETTLE_MS));
      cardWidth.set(timedTo(cross?.width ?? carried.width, SETTLE_MS));
    }
    // A landing off screen has no top to slide to: the card fades where it is.
    if (top === null) cardOpacity.set(timedTo(0, SETTLE_MS, {}, done));
    else cardTop.set(timedTo(top, SETTLE_MS, {}, done));
  };

  const settleRuled = (key: string, gap: number | null) => {
    "worklet";
    settle(key, gap, gap === null ? 0 : columnOf(gap - 1));
  };

  const onRuled = (key: string, gap: number) =>
    scheduleOnUI(settleRuled, key, eventsRef.current.rule?.(key, gap) ?? null);

  const release = (key: string, canceled: boolean) => {
    "worklet";
    if (lift.get()?.key !== key || !dragging.get()) return;
    dragging.set(false);
    const gap = canceled ? null : (target.get()?.gap ?? null);
    const column = landColumn.get();

    target.set(null);
    drawOutline(null);
    // A list with a rule asks it where the row lands first.
    if (ruled && gap !== null) scheduleOnRN(onRuled, key, gap);
    else settle(key, gap, column);
  };

  const cancel = () => {
    "worklet";
    const carried = lift.get();

    if (carried) release(carried.key, true);
  };

  // Between one column and two the list is laid out anew: a carried row goes back.
  const twoColumns = columns !== null;
  const relaidOut = useEffectEvent(() => scheduleOnUI(cancel));

  useEffect(() => {
    relaidOut();
  }, [twoColumns]);

  const loop = useFrameCallback(({ timeSincePreviousFrame }) => {
    "worklet";
    const carried = lift.get();
    const content = measure(layerRef);
    const viewport = page ? measure(page.ref) : measure(listRef);

    if (!carried || !dragging.get() || !content || !viewport) return;
    // The source cell left the list's window and took its gesture: the drag ends as a cancel.
    if (!cells.get()[carried.key]) {
      release(carried.key, true);

      return;
    }

    // Frame-driven auto-scroll, faster the deeper the card's middle is in an end's band.
    const y = carried.origin + carried.top + travel.get() + carried.height / 2;
    const top = viewport.pageY + (page ? 0 : insets.top);
    const bottom = viewport.pageY + viewport.height - (page ? 0 : insets.bottom);
    const depth =
      y < top + EDGE
        ? -(top + EDGE - y) / EDGE
        : y > bottom - EDGE
          ? (y - bottom + EDGE) / EDGE
          : 0;
    let shift = 0;

    if (depth !== 0) {
      // A FlatList's offset is where its content starts on screen; a page tracks its own.
      const offset = page ? page.offset.get() : viewport.pageY - content.pageY;
      const max = (page ? page.contentHeight.get() : contentHeight.get()) - viewport.height;
      const speed = Math.max(-1, Math.min(1, depth)) * EDGE_SPEED;
      const next = Math.max(
        page ? 0 : -insets.top,
        Math.min(max, offset + (speed * (timeSincePreviousFrame ?? 16)) / 1000)
      );

      if (Math.abs(next - offset) > 0.1) {
        if (page) scrollTo(page.ref, 0, next, false);
        else scrollTo(listRef, 0, next, false);
        shift = next - offset;
      }
    }

    // The card's top in the content, which the list scrolled under by `shift` this frame.
    const cardY = carried.top + travel.get() + carried.origin - content.pageY + shift;
    const all = slotsNow();
    const from = indexOf(carried.key);
    const middle = cardY + carried.height / 2;
    const layout = columnsNow.get();
    let over = columnOf(from);

    if (layout) {
      const [left, right] = layout.sides;
      const x = carried.x + travelX.get() + carried.width / 2;

      over = columnAt(layout.pages, pages.get(), (left!.x + left!.width + right!.x) / 2, x, middle);
      cardLeft.set(carried.x + travelX.get());
      const width = layout.sides[over % 2]!.width;

      if (width !== cardWidth.get()) cardWidth.set(width);
    }
    const now = targetAt(slotsIn(all, over), middle);
    const gap = now?.gap ?? null;

    cardTop.set(cardY);
    target.set(now);
    if (gap !== aimed.get()) {
      aimed.set(gap);
      // A list with a rule asks it where the row lands; the rows stay put until it answers.
      if (ruled && gap !== null) scheduleOnRN(onAim, carried.key, gap);
      else landGap.set(gap);
    }
    if (!ruled) landColumn.set(over);
    const column = landGap.get() === null ? columnOf(from) : landColumn.get();
    const slots = slotsIn(all, column);
    const at = placeAt(slots, landGap.get(), from, carried, crossTo(from, column));

    placeRows(at);
    drawOutline(now ? sectionBox(all, now.section, from, at) : null);
    if (now && now.section !== overSection.get()) {
      overSection.set(now.section);
      scheduleOnRN(lightImpact);
    }
  }, false);

  useEffect(() => {
    eventsRef.current = {
      lifted: (key) => {
        loop.setActive(true);
        events.lifted(key);
      },
      placed: events.placed,
      finished: (key, gap) => {
        loop.setActive(false);
        events.finished(key, gap);
      },
      rule: events.rule,
    };
  });

  return {
    listRef,
    layerRef,
    cells,
    cards,
    pages,
    card: { top: cardTop, opacity: cardOpacity, left: cardLeft, width: cardWidth },
    outline: { box: outline, top: outlineTop, height: outlineHeight },
    contentHeight,
    start,
    move,
    release,
  };
}
