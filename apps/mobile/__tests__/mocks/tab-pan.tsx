// What the recipe page's tabs swipe through, for `vi.mock("react-native-gesture-handler")` and
// `vi.mock("react-native-worklets")`: `dragFrom` runs the pans and a worklet runs at once.
import type { ReactNode } from "react";
import React from "react";
import { act, fireEvent } from "@testing-library/react";

type Pan = Record<string, (event: object) => void>;

// The pan of what was last touched.
let touched: Pan = {};

export const GestureDetector = ({ gesture, children }: { gesture: Pan; children?: ReactNode }) => (
  <div onTouchStart={() => (touched = gesture)}>{children}</div>
);
export const usePanGesture = (config: object) => config;
export const scheduleOnRN = <A extends unknown[]>(run: (...args: A) => void, ...args: A) =>
  run(...args);
export const scheduleOnUI = scheduleOnRN;

/** A finger put down on `target`, then dragged sideways by each of `moves`. */
export function dragFrom(target: Element, ...moves: number[]) {
  const call = (name: string, translationX: number) =>
    act(() => touched[name]?.({ translationX, velocityX: 0, canceled: false }));

  fireEvent.touchStart(target);
  call("onActivate", 0);
  for (const move of moves) call("onUpdate", move);

  return { release: () => call("onDeactivate", moves.at(-1) ?? 0) };
}
