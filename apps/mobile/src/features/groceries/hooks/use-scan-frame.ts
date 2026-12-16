import type { BarcodeScanningResult } from "expo-camera";
import type { LayoutRectangle } from "react-native";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { I18nManager } from "react-native";
import { useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { springTo } from "@/lib/motion/spring";

import type { Rect } from "@norish/shared/lib/scan-frame";
import { BARCODE_GONE_MS } from "@norish/shared/lib/barcode";
import { codeFollower, scanFrame } from "@norish/shared/lib/scan-frame";

/** The scanner's frame: at its start until a code is read in the viewfinder, then closed around
 * it and following it, back at the start once it has been gone a second. Outside React renders,
 * as a moving code comes every frame. While not `active` it holds where it is. */
export function useScanFrame(active: boolean) {
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const onCode = useSharedValue(0);
  const [follows] = useState(codeFollower);
  // The viewfinder in the scanner, and the start frame's place in the viewfinder.
  const areaRef = useRef<Rect | null>(null);
  const slotRef = useRef<Rect | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const move = (to: Rect, code: boolean, jump = reduceMotion) => {
    const set = (value: typeof x, next: number) => value.set(jump ? next : springTo(next));

    set(x, to.x);
    set(y, to.y);
    set(width, to.width);
    set(height, to.height);
    set(onCode, code ? 1 : 0);
  };
  const toStart = (jump?: boolean) => {
    const area = areaRef.current;
    const slot = slotRef.current;

    clearTimeout(timerRef.current);
    if (area && slot) move({ ...slot, x: area.x + slot.x, y: area.y + slot.y }, false, jump);
  };
  const laidOut = (ref: typeof areaRef, { x, y, width, height }: LayoutRectangle) => {
    ref.current = { x, y, width, height };
    if (onCode.get() === 0) toStart(true);
  };

  /** A code read: the frame goes to it where it lies in the viewfinder, else to the start. */
  const seen = ({ data, bounds }: BarcodeScanningResult) => {
    const area = areaRef.current;

    if (!area || !follows(data, Date.now())) return;
    const { origin, size } = bounds;
    const frame = scanFrame({ ...origin, ...size }, area);

    if (!frame) return toStart();
    move(frame, true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(toStart, BARCODE_GONE_MS);
  };

  const back = useEffectEvent(() => toStart());

  // Active again, a code still in view keeps the frame; else it goes back after the same second.
  useEffect(() => {
    if (!active) return;
    timerRef.current = setTimeout(back, BARCODE_GONE_MS);

    return () => clearTimeout(timerRef.current);
  }, [active]);

  // Layouts and codes are from the left, and right-to-left swaps `left` for `right`: name the other.
  const edge = I18nManager.isRTL && I18nManager.doLeftAndRightSwapInRTL ? "right" : "left";
  const frameStyle = useAnimatedStyle(() => ({
    [edge]: x.get(),
    top: y.get(),
    width: width.get(),
    height: height.get(),
    opacity: width.get() > 0 ? 1 : 0,
  }));
  const codeStyle = useAnimatedStyle(() => ({ opacity: onCode.get() }));
  const startStyle = useAnimatedStyle(() => ({ opacity: 1 - onCode.get() }));

  return {
    seen,
    frameStyle,
    codeStyle,
    startStyle,
    areaLaidOut: (layout: LayoutRectangle) => laidOut(areaRef, layout),
    slotLaidOut: (layout: LayoutRectangle) => laidOut(slotRef, layout),
  };
}
