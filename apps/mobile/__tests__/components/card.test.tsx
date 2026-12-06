// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; className?: string; testID?: string; onPress?: () => void };

vi.mock("react-native", () => ({
  View: ({ children, className, testID }: Props) => (
    <div className={className} data-testid={testID}>
      {children}
    </div>
  ),
  Text: ({ children }: Props) => <span>{children}</span>,
  Pressable: ({ children, testID, onPress }: Props) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: () => <i data-testid="chevron" />,
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: (name: string) => name }));

const { CardRow } = await import("@/components/card");

describe("CardRow", () => {
  it("opens a choice with a chevron when it is pressable", () => {
    const onPress = vi.fn();

    render(<CardRow label="Store" testID="r" value="Albert Heijn" onPress={onPress} />);
    fireEvent.click(screen.getByTestId("r"));

    expect(onPress).toHaveBeenCalledOnce();
    expect(screen.getByText("Albert Heijn")).toBeTruthy();
    expect(screen.getByTestId("chevron")).toBeTruthy();
  });

  it("holds its end control without a chevron when it is not pressable", () => {
    render(
      <CardRow first label="We keep this" testID="r">
        <span>switch</span>
      </CardRow>
    );

    expect(screen.getByText("switch")).toBeTruthy();
    expect(screen.queryByTestId("chevron")).toBeNull();
    expect(screen.getByTestId("r").className).not.toContain("border-t");
  });

  it("keeps `after` outside the row's button, so VoiceOver reaches it alone", () => {
    render(
      <CardRow after={<i data-testid="after" />} label="chicken" testID="r" onPress={vi.fn()} />
    );

    expect(screen.getByTestId("r").contains(screen.getByTestId("after"))).toBe(false);
  });
});
