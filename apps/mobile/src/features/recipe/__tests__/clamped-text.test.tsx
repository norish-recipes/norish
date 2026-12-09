// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type TextProps = {
  children?: ReactNode;
  numberOfLines?: number;
  accessibilityElementsHidden?: boolean;
  onTextLayout?: (event: { nativeEvent: { lines: unknown[] } }) => void;
};

const held = vi.hoisted(() => ({
  layout: undefined as TextProps["onTextLayout"],
}));

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children, numberOfLines, accessibilityElementsHidden, onTextLayout }: TextProps) => {
    if (onTextLayout) held.layout = onTextLayout;

    return accessibilityElementsHidden ? null : (
      <span data-lines={numberOfLines ?? "all"}>{children}</span>
    );
  },
  Pressable: ({
    children,
    accessibilityState,
    onPress,
  }: {
    children?: ReactNode;
    accessibilityState?: { expanded?: boolean };
    onPress?: () => void;
  }) => (
    <button aria-expanded={accessibilityState?.expanded} type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));

const { ClampedText } = await import("../components/clamped-text");

/** The unclamped copy reports `count` lines. */
const layOut = (count: number) =>
  act(() => held.layout?.({ nativeEvent: { lines: Array.from({ length: count }) } }));

describe("ClampedText", () => {
  beforeEach(() => {
    render(<ClampedText className="" lines={3} text="A dish" />);
  });

  it("draws a text that fits with no toggle", () => {
    layOut(2);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("clamps a long text behind Show more", () => {
    layOut(5);

    expect(screen.getByText("A dish").dataset.lines).toBe("3");
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("recipes.detail.showMore")).toBeTruthy();
  });

  it("opens to the whole text with Show less", () => {
    layOut(5);
    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("A dish").dataset.lines).toBe("all");
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("recipes.detail.showLess")).toBeTruthy();
  });

  it("drops Show less when the open text stops overflowing", () => {
    layOut(5);
    fireEvent.click(screen.getByRole("button"));
    layOut(2);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("A dish").dataset.lines).toBe("all");
  });
});
