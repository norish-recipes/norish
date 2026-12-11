// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useEffect, useRef } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";

import type { StepPager } from "../hooks/use-step-pager";

type Layout = { height: number };
type HostProps = {
  children?: ReactNode;
  onLayout?: (event: { nativeEvent: { layout: Layout } }) => void;
};
// The step measures 200 pt as it mounts.
const Host = ({ children, onLayout }: HostProps) => {
  useEffect(() => onLayout?.({ nativeEvent: { layout: { height: 200 } } }), [onLayout]);

  return <div>{children}</div>;
};

vi.mock("react-native", () => ({ View: Host }));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children?: ReactNode }) => children,
  Pressable: ({ children }: { children?: ReactNode }) => children,
  useNativeGesture: () => ({}),
}));
// A reaction reruns when its dependencies change, or on every render without them, as Reanimated's.
vi.mock("react-native-reanimated", async () => {
  const mock = await import("../../../../__tests__/mocks/reanimated");

  return {
    ...mock,
    default: { ...mock.default, View: Host, ScrollView: Host },
    useAnimatedReaction: <T,>(
      prepare: () => T,
      react: (next: T, previous: T | null) => void,
      deps?: unknown[]
    ) => {
      const previous = useRef<T | null>(null);

      useEffect(() => {
        const next = prepare();

        react(next, previous.current);
        previous.current = next;
      }, deps);
    },
  };
});
vi.mock("@/lib/motion/timed", () => ({ timedTo: (value: number) => value }));
vi.mock("@/lib/window-layout", () => {
  const layout = () => ({ unfolded: false, cookSplit: true });

  return { useWindowLayout: layout, useCookLayout: layout };
});
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("../components/cook-step-body", () => ({ PeekBody: () => null, StepBody: () => null }));

const { StepSlot } = await import("../components/cook-step-slot");

const value = <T,>(initial: T) => {
  let current = initial;

  return { get: () => current, set: (next: T) => void (current = next) };
};

function pagerWith(
  slots: { topSlot: number; bottomSlot: number; firstTop?: number },
  room: StepPager["room"],
  column = 300
) {
  return {
    position: value(0),
    height: value(column),
    scrollAt: value(0),
    scrollMax: value(0),
    room,
    pan: {},
    firstTop: 0,
    peekMaxHeight: 56,
    ...slots,
  } as unknown as StepPager;
}

describe("StepSlot", () => {
  const step = { stepNumber: 1 } as ResolvedCookingModeStep;

  it("gives the peeks their room again when the slots change on the same step", () => {
    const room = value(1) as unknown as StepPager["room"];
    const slot = (pager: StepPager) => (
      <StepSlot current={0} index={0} pager={pager} step={step} onPeekPress={() => {}} />
    );
    const { rerender } = render(slot(pagerWith({ topSlot: 48, bottomSlot: 0 }, room)));

    expect(room.get()).toBe(1);
    rerender(slot(pagerWith({ topSlot: 96, bottomSlot: 96, firstTop: 96 }, room)));
    expect(room.get()).toBeCloseTo(100 / 192);
  });

  it("measures step 1's room against the top slot it has, none where steps are top-aligned", () => {
    const at = (index: number) => {
      const room = value(1) as unknown as StepPager["room"];
      const pager = pagerWith({ topSlot: 48, bottomSlot: 48, firstTop: 0 }, room, 260);

      render(
        <StepSlot current={index} index={index} pager={pager} step={step} onPeekPress={() => {}} />
      );

      return room.get();
    };

    expect(at(0)).toBe(1);
    expect(at(1)).toBeCloseTo(60 / 96);
  });
});
