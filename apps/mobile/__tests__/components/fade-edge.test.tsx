// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useEffect } from "react";
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Layout = { nativeEvent: { layout: { width: number; height: number } } };

const held = vi.hoisted(() => ({ layout: (_event: Layout) => {}, drawn: 0 }));

vi.mock("react-native", () => ({
  View: ({ children, onLayout }: { children?: ReactNode; onLayout?: (event: Layout) => void }) => {
    if (onLayout) held.layout = onLayout;

    return <div>{children}</div>;
  },
}));
vi.mock("react-native-svg", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  const Svg = ({ children }: { children?: ReactNode }) => {
    useEffect(() => {
      held.drawn += 1;
    }, []);

    return <svg>{children}</svg>;
  };

  return { default: Svg, Defs: Pass, LinearGradient: Pass, Rect: () => null, Stop: () => null };
});

const { FadeEdge } = await import("@/components/fade-edge");

const layout = (width: number, height: number) =>
  act(() => held.layout({ nativeEvent: { layout: { width, height } } }));

describe("FadeEdge", () => {
  it("draws its gradient anew whenever its own size changes", () => {
    render(<FadeEdge color="white" edge="bottom" height={154} />);
    layout(466, 154);
    const drawn = held.drawn;

    // The window stays; the fade grows as the keyboard rises under the Search chips.
    layout(466, 442);
    expect(held.drawn).toBe(drawn + 1);
    layout(466, 442);
    expect(held.drawn).toBe(drawn + 1);
  });
});
