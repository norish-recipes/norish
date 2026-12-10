// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useEffect, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = {
  children?: ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { selected?: boolean; checked?: boolean };
  className?: string;
  testID?: string;
  onPress?: () => void;
  onLayout?: (event: { nativeEvent: { layout: Box } }) => void;
  style?: object;
};
type Box = { x: number; y: number; width: number; height: number };
const host = ({ children, testID, accessibilityRole, accessibilityLabel }: Props) => (
  <div aria-label={accessibilityLabel} data-testid={testID} role={accessibilityRole}>
    {children}
  </div>
);

const platform = vi.hoisted(() => ({ OS: "android" }));
const device = vi.hoisted(() => ({
  fontScale: 1,
  rtl: false,
  /** Each testID's and label's frame, as the layout reports it. */
  frames: {} as Record<string, Box>,
}));

/** Reports a node's frame, when the test gave it one, as a native layout would. */
function useFrame(key: string | undefined, onLayout: Props["onLayout"]) {
  useEffect(() => {
    const layout = key ? device.frames[key] : undefined;

    if (layout) onLayout?.({ nativeEvent: { layout } });
  }, [key]);
}

vi.mock("react-native", () => ({
  Platform: platform,
  PixelRatio: { get: () => 3 },
  useWindowDimensions: () => ({ fontScale: device.fontScale }),
  I18nManager: {
    get isRTL() {
      return device.rtl;
    },
    doLeftAndRightSwapInRTL: true,
  },
  View: host,
  Text: ({ children, style, onLayout }: Props) => {
    // The hidden row draws each label at full size to measure it.
    const hidden = (style as { color?: string }).color === undefined;

    useFrame(`${hidden ? "natural" : "label"}-${String(children)}`, onLayout);

    return <span style={style}>{children}</span>;
  },
  Pressable: ({
    children,
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
    className,
    testID,
    onPress,
    onLayout,
  }: Props) => {
    useFrame(testID, onLayout);

    return (
      <button
        aria-label={accessibilityLabel}
        className={className}
        aria-selected={accessibilityState?.selected}
        aria-checked={accessibilityState?.checked}
        role={accessibilityRole}
        data-testid={testID}
        onClick={onPress}
      >
        {children}
      </button>
    );
  },
}));
// The thumb's animated style is read as the view's own, so its place can be asserted.
vi.mock("react-native-reanimated", async () => ({
  ...(await import("./../mocks/reanimated")),
  default: {
    View: ({ style }: { style: object[] }) => (
      <div data-testid="thumb" style={Object.assign({}, ...style)} />
    ),
  },
  useAnimatedStyle: (style: () => object) => style(),
  // Held across renders, as a real shared value is.
  useSharedValue: <T,>(initial: T) =>
    useState(() => {
      const box = {
        value: initial,
        get: () => box.value,
        set: (next: T) => void (box.value = next),
      };

      return box;
    })[0],
}));
vi.mock("@/lib/motion/spring", () => ({ springTo: (to: number) => to }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: (name: string) => name }));

const { Segmented } = await import("@/components/segmented");

const segments = [
  { value: "a", label: "A", testID: "seg-a" },
  { value: "b", label: "B", testID: "seg-b" },
] as const;

function segmented(value: "a" | "b" | null, iconOnly = false, tabsLabel?: string) {
  const onChange = vi.fn();

  render(
    <Segmented
      iconOnly={iconOnly}
      tabsLabel={tabsLabel}
      segments={segments}
      testID="seg"
      value={value}
      onChange={onChange}
    />
  );

  return onChange;
}

describe("Segmented", () => {
  beforeEach(() => Object.assign(device, { fontScale: 1, rtl: false, frames: {} }));

  it("is a labelled tab list of tabs where it switches views", () => {
    segmented("a", false, "Content");

    expect(screen.getByRole("tablist").getAttribute("aria-label")).toBe("Content");
    expect(screen.getByRole("tablist")).toBe(screen.getByTestId("seg"));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("is a tab bar of buttons on iOS, the roles VoiceOver speaks as tabs", () => {
    platform.OS = "ios";
    segmented("a", false, "Content");
    platform.OS = "android";

    expect(screen.getByRole("tabbar")).toBe(screen.getByTestId("seg"));
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByTestId("seg-a").getAttribute("aria-selected")).toBe("true");
  });

  it("marks the picked tab selected", () => {
    segmented("b", false, "Content");

    expect(screen.getByTestId("seg-a").getAttribute("aria-selected")).toBe("false");
    expect(screen.getByTestId("seg-b").getAttribute("aria-selected")).toBe("true");
  });

  it("is a radio group of radios, the picked one checked, where it picks a value", () => {
    segmented("b");

    expect(screen.getByRole("radiogroup")).toBe(screen.getByTestId("seg"));
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByTestId("seg-a").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("seg-b").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("seg-b").getAttribute("aria-selected")).toBeNull();
  });

  it("fills the picked segment until the thumb is placed, so its first frame shows the pick", () => {
    segmented("b");

    expect(screen.getByTestId("seg-b").className).toContain("bg-thumb");
    expect(screen.getByTestId("seg-a").className).not.toContain("bg-thumb");
  });

  it("picks none for a null value", () => {
    segmented(null, false, "Content");

    expect(screen.getByTestId("seg-a").getAttribute("aria-selected")).toBe("false");
    expect(screen.getByTestId("seg-b").getAttribute("aria-selected")).toBe("false");
  });

  it("reports the pressed segment's value", () => {
    const onChange = segmented("a");

    fireEvent.click(screen.getByTestId("seg-b"));

    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("names an icon-only segment by its label alone", () => {
    segmented("a", true);

    expect(screen.getByLabelText("B").textContent).toBe("");
  });

  it("shrinks even labels at a large font scale, following a change while open", () => {
    // A label as wide as its segment leaves no room: the floor sets the size.
    device.frames = {
      "seg-a": { x: 0, y: 0, width: 100, height: 36 },
      "seg-b": { x: 102, y: 0, width: 100, height: 36 },
      "natural-A": { x: 0, y: 0, width: 200, height: 20 },
      "natural-B": { x: 0, y: 0, width: 200, height: 20 },
      "label-A": { x: 14, y: 0, width: 72, height: 20 },
      "label-B": { x: 14, y: 0, width: 72, height: 20 },
    };
    const size = () => Number.parseFloat(screen.getAllByText("A").at(-1)!.style.fontSize);
    const control = <Segmented segments={segments} testID="seg" value="a" onChange={() => {}} />;
    const { rerender } = render(control);
    const atDefault = size();

    device.fontScale = 2;
    rerender(<Segmented segments={segments} testID="seg" value="b" onChange={() => {}} />);

    expect(atDefault).toBeLessThan(15);
    expect(size()).toBeLessThan(atDefault);
  });

  it.each([
    ["compact", { size: "compact" } as const, "13px"],
    ["icon-only", { iconOnly: true } as const, undefined],
  ])("leaves %s labels as they are at a large font scale", (_, props, fontSize) => {
    device.fontScale = 2;
    render(<Segmented {...props} segments={segments} testID="seg" value="a" onChange={() => {}} />);

    expect(screen.queryByText("A")?.style.fontSize).toBe(fontSize);
  });

  it.each([2, 3])("sits the thumb on the picked one of %i segments, right-to-left", (count) => {
    const all = ["a", "b", "c"].slice(0, count);

    device.rtl = true;
    // Frames are from the left: the first segment is the rightmost.
    device.frames = Object.fromEntries(
      all.map((value, index) => [
        `seg-${value}`,
        { x: (count - 1 - index) * 102, y: 0, width: 100, height: 36 },
      ])
    );

    for (const [index, value] of all.entries()) {
      const { unmount } = render(
        <Segmented
          segments={all.map((key) => ({ value: key, label: key, testID: `seg-${key}` }))}
          testID="seg"
          value={value}
          onChange={() => {}}
        />
      );
      const thumb = screen.getByTestId("thumb").style;

      // Native swaps `right` back to `left` in right-to-left, so it carries the frame's x.
      expect([thumb.right, thumb.left, thumb.width]).toEqual([
        `${(count - 1 - index) * 102}px`,
        "",
        "100px",
      ]);
      unmount();
    }
  });
});
