// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";

import type { StepPager } from "../hooks/use-step-pager";

const pass = ({ children }: { children?: ReactNode }) => children;

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-gesture-handler", () => ({
  InterceptingGestureDetector: pass,
  VirtualGestureDetector: pass,
  Pressable: pass,
  useNativeGesture: () => ({}),
}));
vi.mock("react-native-screens/experimental", () => ({
  ScrollViewMarker: ({
    children,
    scrollEdgeEffects,
  }: {
    children?: ReactNode;
    scrollEdgeEffects?: object;
  }) => (
    <div data-edges={JSON.stringify(scrollEdgeEffects)} data-testid="marker">
      {children}
    </div>
  ),
}));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("../components/cook-step-body", () => ({
  StepBody: () => <p data-testid="step-body" />,
  PeekBody: () => null,
}));

const { StepSlot } = await import("../components/cook-step-slot");

const value = <T,>(v: T) => ({ get: () => v, set: () => {} });

describe("StepSlot", () => {
  it("keeps every system scroll edge effect off the step, whose fades are cook mode's own", () => {
    const pager = {
      position: value(0),
      height: value(600),
      inset: value(0),
      scrollAt: value(0),
      scrollMax: value(0),
      pan: {},
    } as unknown as StepPager;

    render(
      <StepSlot
        current={0}
        index={0}
        pager={pager}
        step={{ stepNumber: 1 } as ResolvedCookingModeStep}
        onPeekPress={() => {}}
      />
    );

    const marker = screen.getByTestId("marker");

    expect(JSON.parse(marker.dataset.edges ?? "{}")).toEqual({
      bottom: "hidden",
      left: "hidden",
      right: "hidden",
      top: "hidden",
    });
    // The marker finds its scroll view only as its one direct child.
    expect(marker.children).toHaveLength(1);
    expect(marker.firstElementChild?.contains(screen.getByTestId("step-body"))).toBe(true);
  });
});
