// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const motion = vi.hoisted(() => ({ reduced: false }));

type Props = { children?: ReactNode; accessibilityLabel?: string; style?: { direction?: string } };
const host = ({ children, accessibilityLabel, style }: Props) => (
  <span aria-label={accessibilityLabel} data-direction={style?.direction}>
    {children}
  </span>
);

vi.mock("react-native", () => ({ View: host, Text: host }));
type ConfigProps = { children?: ReactNode; skipEntering?: boolean; skipExiting?: boolean };

vi.mock("react-native-reanimated", async () => ({
  ...(await import("./../mocks/reanimated")),
  useReducedMotion: () => motion.reduced,
  LayoutAnimationConfig: ({ children, skipEntering, skipExiting }: ConfigProps) => (
    <div
      data-skip-entering={String(Boolean(skipEntering))}
      data-skip-exiting={String(Boolean(skipExiting))}
      data-testid="layout-animation-config"
    >
      {children}
    </div>
  ),
}));

const { RollingText } = await import("@/components/rolling-text");

describe("RollingText", () => {
  it("is one label for the whole value, drawn a slot per character", () => {
    const { container } = render(<RollingText rising={false} value="10:00" />);

    expect(screen.getByLabelText("10:00")).toBeTruthy();
    // Each slot draws its character twice: unseen to size it, and the one that rolls.
    expect(container.textContent).toBe("1100::0000");
  });

  it("pads a number to its slots from the left so a short value keeps its place", () => {
    const { container } = render(<RollingText rising slots={5} value="9:59" />);

    // A figure space is a digit wide, so the blank slot keeps the row's width.
    expect(container.textContent?.startsWith("\u2007\u2007")).toBe(true);
  });

  it("keeps a word's spaces and grows it at its end", () => {
    const { container } = render(<RollingText growth="end" rising value="a b" />);

    expect(container.textContent).toBe("aa  bb");
  });

  it("lays a number's slots out left to right, as digits read in right-to-left locales too", () => {
    render(<RollingText rising value="320" />);

    expect(screen.getByLabelText("320").dataset.direction).toBe("ltr");
  });

  it("lets a word's slots follow the locale's direction", () => {
    render(<RollingText growth="end" rising value="ab" />);

    expect(screen.getByLabelText("ab").dataset.direction).toBeUndefined();
  });

  it("leaves whole, so its slots' exits never play over the screen that replaces it", () => {
    render(<RollingText rising value="907" />);

    const config = screen.getByTestId("layout-animation-config");

    // Only a change rolls: the row neither rolls in when it appears nor out when it goes.
    expect(config.dataset.skipEntering).toBe("true");
    expect(config.dataset.skipExiting).toBe("true");
    // The config wraps the whole row, so unmounting it flags every slot.
    expect(config.contains(screen.getByLabelText("907"))).toBe(true);
  });

  it("draws plain text under Reduce Motion", () => {
    motion.reduced = true;
    const { container } = render(<RollingText rising value="10:00" />);

    expect(container.textContent).toBe("10:00");
    motion.reduced = false;
  });
});
