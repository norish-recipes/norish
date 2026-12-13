// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const layoutProps = vi.hoisted(() => [] as unknown[]);

vi.mock("react-native", () => ({
  StyleSheet: { absoluteFill: { position: "absolute" } },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => ({
  default: {
    View: ({ children, layout }: { children?: ReactNode; layout?: unknown }) => {
      if (layout !== undefined) layoutProps.push(layout);

      return <div>{children}</div>;
    },
  },
}));
vi.mock("@/lib/motion/layout", () => ({
  SPRING_FADE_IN: "fade-in",
  SPRING_FADE_OUT: "fade-out",
  SPRING_ZOOM_IN: "zoom-in",
  SPRING_ZOOM_OUT: "zoom-out",
}));
vi.mock("@/components/timer-capsule", () => ({ TimerCapsule: () => <span>timer</span> }));
vi.mock("@/features/shell/components/accessory-action", () => ({
  AccessoryAction: ({ action }: { action: { testID: string } }) => <span>{action.testID}</span>,
}));

const { ShellAccessory } = await import("@/features/shell/components/shell-accessory");
const { accessoryPlan } = await import("@/features/shell/utils/accessory-plan");

describe("ShellAccessory", () => {
  it("uses no Reanimated layout transition that would fight UIKit's accessory resize on scroll", () => {
    layoutProps.length = 0;
    render(<ShellAccessory plan={accessoryPlan({ path: "/" }, true, "all")} />);

    expect(layoutProps).toEqual([]);
  });
});
