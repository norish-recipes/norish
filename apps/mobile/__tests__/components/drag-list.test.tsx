// @vitest-environment jsdom
import type { DragRow, Drop } from "@/components/drag-list/drag-list";
import type { CSSProperties, ReactNode } from "react";
import type { ViewStyle } from "react-native";
import React, { useEffect, useRef, useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Layout = { nativeEvent: { layout: { x: number; y: number; width: number; height: number } } };
type Style = ViewStyle | (() => ViewStyle) | null | undefined | false | Style[];
type HostProps = {
  children?: ReactNode;
  testID?: string;
  style?: Style;
  onLayout?: (event: Layout) => void;
};
type Pan = {
  onActivate: () => void;
  onUpdate: (event: { translationX: number; translationY: number }) => void;
  onDeactivate: (event: { canceled: boolean }) => void;
};

const native = vi.hoisted(() => ({ rtl: false, frame: () => {} }));
// Each row's hold, by the order the rows are drawn in.
const pans: Pan[] = [];
const styles = new WeakMap<Element, Style>();
const ROW = 50;

const flat = (style: Style): ViewStyle =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : typeof style === "function"
      ? style()
      : style || {};

/** A view 50 pt tall, stacked under its siblings, that reports its layout once mounted. */
function Host({ children, testID, style, onLayout }: HostProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = ref.current!;
    const y = [...(view.parentElement?.children ?? [])].indexOf(view) * ROW;

    styles.set(view, style);
    onLayout?.({ nativeEvent: { layout: { x: 0, y, width: 400, height: ROW } } });
  });

  return (
    <div ref={ref} data-testid={testID}>
      {children}
    </div>
  );
}

vi.mock("react-native", () => ({
  I18nManager: {
    get isRTL() {
      return native.rtl;
    },
  },
  Pressable: Host,
  ScrollView: Host,
  StyleSheet: { flatten: flat },
  View: Host,
  useWindowDimensions: () => ({ width: 951, height: 669, fontScale: 1 }),
  FlatList: ({
    data,
    renderItem,
    renderScrollComponent,
    CellRendererComponent: Cell,
  }: {
    data: { key: string }[];
    renderItem: (info: { item: unknown; index: number }) => ReactNode;
    renderScrollComponent: (props: { children: ReactNode }) => ReactNode;
    CellRendererComponent: React.ComponentType<{
      item: unknown;
      index: number;
      children: ReactNode;
    }>;
  }) =>
    renderScrollComponent({
      children: data.map((item, index) => (
        <Cell key={item.key} index={index} item={item}>
          {renderItem({ item, index })}
        </Cell>
      )),
    }),
}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  usePanGesture: (pan: Pan) => {
    useEffect(() => void pans.push(pan));

    return pan;
  },
}));
vi.mock("react-native-reanimated", async () => ({
  ...(await import("../mocks/reanimated")),
  default: { View: Host, ScrollView: Host, createAnimatedComponent: <T,>(view: T) => view },
  useSharedValue: <T,>(value: T) => {
    const [box] = useState(() => ({
      value,
      get: () => box.value,
      set: (next: T) => void (box.value = next),
      modify: (change: (now: T) => T) => void (box.value = change(box.value)),
    }));

    return box;
  },
  useAnimatedStyle: (style: () => CSSProperties) => style,
  useComposedEventHandler: () => undefined,
  measure: () => ({ x: 0, y: 0, width: 951, height: 600, pageX: 0, pageY: 0 }),
  scrollTo: () => {},
  useFrameCallback: (frame: (info: object) => void) => {
    native.frame = () => frame({});

    return { setActive: () => {} };
  },
  cubicBezier: () => "",
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
// A settle ends at once.
vi.mock("@/lib/motion/timed", () => ({
  timedTo: (to: number, _ms: number, _options: unknown, done?: () => void) => {
    done?.();

    return to;
  },
}));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {}, mediumImpact: () => {} }));
vi.mock("@/lib/window-layout", async () =>
  (await import("../mocks/window-layout")).windowAt(() => [951, 669, 84, 1, native.rtl])
);

const { DragList, useIsCarried } = await import("@/components/drag-list/drag-list");
const { windowLayout } = await import("@/lib/window-layout");

const rows: DragRow<string, string>[] = [
  { kind: "heading", key: "Aldi", value: "Aldi" },
  { kind: "item", key: "milk", value: "milk" },
  { kind: "heading", key: "Lidl", value: "Lidl" },
  { kind: "item", key: "bread", value: "bread" },
];

function Row({ name }: { name: string }) {
  return <span data-testid={useIsCarried() ? `carried-${name}` : name}>{name}</span>;
}

/** Aldi in the first column and Lidl in the second, on a page that pads the side bar's room itself. */
function TwoStores({ onDrop }: { onDrop: (drop: Drop<string, string>) => void }) {
  const layout = windowLayout(951, 669, 84, 1, native.rtl);

  return (
    <DragList
      columns={{
        fold: layout,
        pages: () => [{ key: "page", start: 0, split: 2, end: 4 }],
      }}
      contentContainerStyle={layout.barSide.padding(layout.sideBar)}
      renderHeading={(name) => name}
      renderItem={(name) => <Row name={name} />}
      rows={rows}
      onDrop={onDrop}
    />
  );
}

/** Where the carried card's left edge sits on the screen, from its styles as React Native reads them:
 * `left` counts from the right in right to left, a transform from the left always. */
function carriedLeft(name: string) {
  const card = screen.getByTestId(`carried-${name}`).parentElement!;
  const layer = flat(styles.get(card.parentElement!));
  const { transform, width } = flat(styles.get(card));
  const moved = (transform as { translateX?: number }[]).find((one) => "translateX" in one)!;
  const start = Number(layer.left ?? 0);
  const at = native.rtl ? 951 - start - Number(width) : start;

  return at + moved.translateX!;
}

/** Where the faded copy of a row lifted at `from` sits on the screen, anchored by its start edge. */
function afterImageLeft(name: string, from: number) {
  const { transform, width } = flat(styles.get(screen.getByTestId(name).parentElement!));
  const moved = (transform as { translateX?: number }[]).find((one) => "translateX" in one)!;
  const ownWidth = windowLayout(951, 669, 84, 1, native.rtl).rowColumns.sides[0]!.width;

  return from + moved.translateX! + (native.rtl ? ownWidth - Number(width) : 0);
}

/** Lifts `milk`, the first row a hold lifts. */
function lift(onDrop = vi.fn()) {
  render(<TwoStores onDrop={onDrop} />);
  const [milk] = pans;

  act(() => milk!.onActivate());
  act(() => native.frame());

  return { milk: milk!, onDrop };
}

beforeEach(() => {
  pans.length = 0;
});

// A row reaches 20 pt past its column on each side, its own margins.
describe.each([
  { reading: "left to right", rtl: false, lifted: 0, landing: 475.5, toOther: 1 },
  { reading: "right to left", rtl: true, lifted: 475.5, landing: 0, toOther: -1 },
])("a drag between the two columns, $reading", ({ rtl, lifted, landing, toOther }) => {
  beforeEach(() => {
    native.rtl = rtl;
  });

  it("lifts the card where its row is and keeps it under the finger", () => {
    const { milk } = lift();

    expect(carriedLeft("milk")).toBe(lifted);

    act(() => milk.onUpdate({ translationX: 60 * toOther, translationY: 0 }));
    act(() => native.frame());
    expect(carriedLeft("milk")).toBe(lifted + 60 * toOther);
  });

  it("lands in the other column once the card crosses the fold", () => {
    const { milk, onDrop } = lift();

    act(() => milk.onUpdate({ translationX: 450 * toOther, translationY: 0 }));
    act(() => native.frame());
    act(() => milk.onDeactivate({ canceled: false }));

    expect(onDrop).toHaveBeenCalledWith(expect.objectContaining({ item: "milk", heading: "Lidl" }));
  });

  it("shows where the card would land in the other column", () => {
    const { milk } = lift();

    act(() => milk.onUpdate({ translationX: 450 * toOther, translationY: 0 }));
    act(() => native.frame());

    expect(afterImageLeft("milk", lifted)).toBe(landing);
  });

  it("stays in its column when carried the other way", () => {
    const { milk, onDrop } = lift();

    act(() => milk.onUpdate({ translationX: -450 * toOther, translationY: 0 }));
    act(() => native.frame());
    act(() => milk.onDeactivate({ canceled: false }));

    expect(onDrop).not.toHaveBeenCalled();
  });
});
