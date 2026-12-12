import type { ReactNode } from "react";
import React, { useEffect, useRef } from "react";
import { act } from "@testing-library/react";

type Layout = { nativeEvent: { layout: { width: number } } };
type Props = {
  children?: ReactNode;
  value?: string;
  className?: string;
  testID?: string;
  style?: { width?: number; minWidth?: number };
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; expanded?: boolean };
  onPress?: () => void;
  onLayout?: (event: Layout) => void;
};

const mounted = new Set<() => void>();

/** `held` keeps newly mounted views unmeasured; `width` is what the testID-ed outer view gets. */
export const measure = { held: false, outerTestID: "", width: 0 };

/** Lays every mounted view out again, as a native layout pass does. */
export function layoutAll() {
  act(() => mounted.forEach((report) => report()));
}

/** A React Native view that lays out: the outer view `measure.width` wide, anything else as wide as
 * its longest child's text, 10 points a character. */
export function MeasuringHost({
  children,
  value,
  className,
  testID,
  style,
  numberOfLines,
  adjustsFontSizeToFit,
  accessibilityLabel,
  accessibilityState,
  onPress,
  onLayout,
}: Readonly<Props>) {
  const ref = useRef<HTMLDivElement>(null);
  const report = useRef(() => {});

  useEffect(() => {
    report.current = () => {
      const widths = Array.from(ref.current?.childNodes ?? [], (node) => node.textContent!.length);
      const width =
        testID && testID === measure.outerTestID ? measure.width : Math.max(0, ...widths) * 10;

      onLayout?.({ nativeEvent: { layout: { width } } });
    };
  });

  useEffect(() => {
    const run = () => report.current();

    mounted.add(run);
    // Once, as a native view lays out.
    if (!measure.held) run();

    return () => void mounted.delete(run);
  }, []);

  return (
    <div
      ref={ref}
      aria-label={accessibilityLabel}
      aria-expanded={accessibilityState?.expanded}
      aria-selected={accessibilityState?.selected}
      className={className}
      data-testid={testID}
      data-width={style?.width}
      data-min-width={style?.minWidth}
      data-fit={adjustsFontSizeToFit ? numberOfLines : undefined}
      onClick={(event) => {
        // The innermost view with a press takes it, as React Native's responder does.
        if (!onPress) return;
        event.stopPropagation();
        onPress();
      }}
    >
      {value ?? children}
    </div>
  );
}
