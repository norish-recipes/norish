// @vitest-environment jsdom
/** The ↖ fill arrow: a 44 pt target with no slop, pointing at the field's start. */
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const i18n = vi.hoisted(() => ({ isRTL: false }));

type Props = { children?: ReactNode; className?: string; hitSlop?: number; testID?: string };

vi.mock("react-native", () => ({
  I18nManager: i18n,
  Pressable: ({ children, className, hitSlop, testID }: Props) => (
    <button className={className} data-hitslop={hitSlop} data-testid={testID}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/icon", () => ({
  Ionicons: ({ style }: { style: { transform: { rotate: string }[] } }) => (
    <i data-testid="icon" data-rotate={style.transform[0]!.rotate} />
  ),
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));

const { FillArrow } = await import("../components/fill-arrow");

describe("FillArrow", () => {
  beforeEach(() => {
    i18n.isRTL = false;
  });

  it("is a 44 pt square of its own, with no slop past it", () => {
    render(<FillArrow label="Fill chicken" testID="arrow" onPress={vi.fn()} />);
    const arrow = screen.getByTestId("arrow");

    expect(arrow.className).toContain("size-11");
    expect(arrow.dataset.hitslop).toBeUndefined();
  });

  it("points up toward the field's start: top-left, top-right when mirrored", () => {
    const { unmount } = render(<FillArrow label="Fill" testID="arrow" onPress={vi.fn()} />);

    expect(screen.getByTestId("icon").dataset.rotate).toBe("-45deg");
    unmount();
    i18n.isRTL = true;
    render(<FillArrow label="Fill" testID="arrow" onPress={vi.fn()} />);
    expect(screen.getByTestId("icon").dataset.rotate).toBe("45deg");
  });
});
