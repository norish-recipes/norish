// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { windowLayout } from "@/lib/window-layout";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Box = { marginLeft?: number; width?: number };

const held = vi.hoisted(() => ({ width: 951, height: 669 }));

vi.mock("react-native", () => ({
  View: ({ children, style }: { children?: ReactNode; style?: Box }) => (
    <div data-margin={style?.marginLeft} data-testid="box" data-width={style?.width}>
      {children}
    </div>
  ),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ right: 84 }) }));
vi.mock("@/lib/window-layout", async (actual) => {
  const real = await actual<typeof import("@/lib/window-layout")>();

  return { ...real, useWindowLayout: () => real.windowLayout(held.width, held.height, 84) };
});

const { FoldColumns } = await import("@/components/fold-columns");

const boxes = () =>
  screen.getAllByTestId("box").map((box) => ({
    margin: Number(box.dataset.margin ?? 0),
    width: Number(box.dataset.width ?? 0),
  }));

describe("FoldColumns on the unfolded Duo", () => {
  const { columns } = windowLayout(951, 669, 84);

  it("puts each side on its column from a parent with no padding", () => {
    render(<FoldColumns at={0} left="a" right="b" />);
    const [row, left, right] = boxes();

    // Columns 20-455 and 495-867: the row moves in by the page margin the parent lacks.
    expect(row!.margin).toBe(20);
    expect(left).toEqual({ margin: 0, width: columns.left.width });
    expect(right).toEqual({ margin: 40, width: columns.right.width });
    expect(row!.margin + left!.width + right!.margin).toBe(columns.right.left);
  });

  it("stays put inside a parent padded to the page margin", () => {
    render(<FoldColumns at={20} left="a" right="b" />);

    expect(boxes()[0]!.margin).toBe(0);
  });

  it("stacks both sides with no box when closed", () => {
    held.width = 466;
    held.height = 678;
    render(<FoldColumns at={0} left="a" right="b" />);

    expect(screen.queryAllByTestId("box")).toHaveLength(0);
    held.width = 951;
    held.height = 669;
  });
});
