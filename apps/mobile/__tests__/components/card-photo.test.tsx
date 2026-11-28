// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { CardPhoto } from "@/components/card-photo";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ fail: () => {} }));

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div data-testid="placeholder">{children}</div>,
}));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/on-sheet", () => ({ useGroupedFill: () => "bg-surface" }));
vi.mock("@/components/server-image", () => ({
  ServerImage: ({ path, onError }: { path: string; onError: () => void }) => (
    (held.fail = onError),
    (<img alt="" data-testid="photo" src={path} />)
  ),
}));

describe("CardPhoto", () => {
  it("shows the placeholder for a photo that fails to load, and tries the next photo", () => {
    const { rerender } = render(<CardPhoto className="" image="/gone.jpg" />);

    expect(screen.queryByTestId("photo")).not.toBeNull();
    act(() => held.fail());
    expect(screen.queryByTestId("photo")).toBeNull();
    expect(screen.queryByTestId("placeholder")).not.toBeNull();

    rerender(<CardPhoto className="" image="/next.jpg" />);
    expect(screen.queryByTestId("photo")).not.toBeNull();

    // The cell recycled back to the first photo tries it again.
    rerender(<CardPhoto className="" image="/gone.jpg" />);
    expect(screen.queryByTestId("photo")).not.toBeNull();
  });
});
