// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Props = {
  children?: ReactNode;
  className?: string;
  accessibilityLabel?: string;
  accessibilityState?: { disabled?: boolean };
  disabled?: boolean;
  testID?: string;
  onPress?: () => void;
  maxFontSizeMultiplier?: number;
  style?: object;
};

vi.mock("react-native", () => ({
  Text: ({ children, maxFontSizeMultiplier }: Props) => (
    <span data-max-scale={maxFontSizeMultiplier}>{children}</span>
  ),
  View: ({ children, testID, style }: Props) => (
    <div data-style={JSON.stringify(style)} data-testid={testID}>
      {children}
    </div>
  ),
  Pressable: ({ children, className, accessibilityLabel, disabled, testID, onPress }: Props) => (
    <button
      aria-label={accessibilityLabel}
      className={className}
      data-testid={testID}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: (name: string) => name }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("@expo/ui/swift-ui", () => ({ Host: () => null, Image: () => null }));

const { IconButton } = await import("@/components/icon-button");
const { PillButton } = await import("@/components/pill-button");
const { Pill } = await import("@/components/pill");
const { PILL_TEXT_SCALE } = await import("@/lib/text-scale");

describe("IconButton", () => {
  it("presses", () => {
    const onPress = vi.fn();

    render(<IconButton icon="add" label="Add" testID="b" onPress={onPress} />);
    fireEvent.click(screen.getByTestId("b"));

    expect(onPress).toHaveBeenCalledOnce();
  });

  it("is dimmed and gives no press while disabled", () => {
    const onPress = vi.fn();

    render(<IconButton disabled icon="add" label="Add" testID="b" onPress={onPress} />);
    fireEvent.click(screen.getByTestId("b"));

    expect(screen.getByTestId("b").className).toContain("opacity-40");
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("PillButton", () => {
  it("presses and shows its label", () => {
    const onPress = vi.fn();

    render(<PillButton label="Select all" testID="p" onPress={onPress} />);
    fireEvent.click(screen.getByTestId("p"));

    expect(screen.getByText("Select all")).toBeTruthy();
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("caps its label at the pill text scale", () => {
    render(<PillButton label="Manage" onPress={() => {}} />);

    expect(screen.getByText("Manage").dataset.maxScale).toBe(String(PILL_TEXT_SCALE));
  });
});

describe("Pill", () => {
  it("caps its label at the pill text scale and grows past its height rather than clip it", () => {
    render(
      <Pill size="tag" testID="pill">
        Estimated
      </Pill>
    );

    expect(screen.getByText("Estimated").dataset.maxScale).toBe(String(PILL_TEXT_SCALE));
    expect(JSON.parse(screen.getByTestId("pill").dataset.style ?? "{}")).toMatchObject({
      minHeight: 24,
    });
  });
});
