import type { CSSProperties, ReactNode } from "react";
import { useLayoutEffect, useRef } from "react";

export type SplitBarSegment = {
  key: string;
  /** Its share of the bar, in any unit the segments share. */
  weight: number;
  colorClassName: string;
  name: ReactNode;
  value: ReactNode;
  testId?: string;
};

type SplitBarProps<Segment = SplitBarSegment> = { label: string; segments: Segment[] };

/** One segment's colour, as tall as the bar. */
function Bar({ segment, style }: { segment: SplitBarSegment; style?: CSSProperties }) {
  return (
    <span
      className={`block h-2 rounded-full ${segment.colorClassName}`}
      data-testid={segment.testId}
      style={style}
    />
  );
}

const share = (segment: SplitBarSegment) => `${segment.weight} 1 0%`;

/**
 * Each label's left margin in a flex row: under its own segment's start, pushed along only as far
 * as its neighbours need. Null when the labels cannot share one line.
 */
export function labelMargins(starts: number[], widths: number[], gap: number, width: number) {
  const used = widths.reduce((sum, next) => sum + next + gap, -gap);

  if (used > width) return null;

  let end = -gap;
  const lefts = widths.map((own, index) => {
    const left = Math.max(starts[index] ?? 0, end + gap);

    end = left + own;

    return left;
  });
  let limit = width + gap;

  for (let index = lefts.length - 1; index >= 0; index--) {
    lefts[index] = Math.min(lefts[index]!, limit - gap - widths[index]!);
    limit = lefts[index]!;
  }

  return lefts.map((left, index) =>
    index === 0 ? left : left - lefts[index - 1]! - widths[index - 1]! - gap
  );
}

/** The bar's `gap-1`, in px. */
const BAR_GAP = 4;

function placeLabels(row: HTMLElement, weights: number[]) {
  const labels = Array.from(row.children) as HTMLElement[];
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const drawn = weights.filter((weight) => weight > 0).length;
  const barWidth = row.clientWidth - BAR_GAP * Math.max(drawn - 1, 0);
  let before = 0;
  let drawnBefore = 0;
  const starts = weights.map((weight) => {
    const start = (total ? (before / total) * barWidth : 0) + BAR_GAP * drawnBefore;

    before += weight;
    drawnBefore += weight > 0 ? 1 : 0;

    return start;
  });
  const margins = labelMargins(
    starts,
    labels.map((label) => label.offsetWidth),
    Number.parseFloat(getComputedStyle(row).columnGap) || 0,
    row.clientWidth
  );

  row.style.flexWrap = margins ? "nowrap" : "wrap";
  labels.forEach((label, index) => {
    label.style.marginInlineStart = `${margins?.[index] ?? 0}px`;
  });
}

/**
 * One bar split into coloured segments sized by weight alone, each label under its own segment
 * where it has room; a zero weight draws no segment but keeps its label.
 */
export function ColumnSplitBar({ label, segments }: SplitBarProps) {
  const rowRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const row = rowRef.current;

    if (!row) return;

    const weights = segments.map((segment) => segment.weight);
    // Also fires when a hidden tab is shown and when a rolling figure changes width.
    const observer = new ResizeObserver(() => placeLabels(row, weights));

    placeLabels(row, weights);
    for (const element of [row, ...row.children]) observer.observe(element);

    return () => observer.disconnect();
  });

  return (
    <div aria-label={label} className="flex flex-col gap-2" role="img">
      <div className="flex gap-1">
        {segments
          .filter((segment) => segment.weight > 0)
          .map((segment) => (
            <Bar key={segment.key} segment={segment} style={{ flex: share(segment) }} />
          ))}
      </div>
      <div ref={rowRef} aria-hidden className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
        {segments.map((segment) => (
          <span
            key={segment.key}
            className="flex max-w-full shrink-0 flex-wrap items-baseline gap-x-1.5"
          >
            <span className="text-muted">{segment.name}</span>
            <span className="font-semibold">{segment.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The same bar with its labels at its two ends; `atEnd` keeps a last label at the end. */
export function EndSplitBar({
  label,
  segments,
}: SplitBarProps<SplitBarSegment & { atEnd?: boolean }>) {
  return (
    <div aria-label={label} className="flex flex-col gap-2" role="img">
      <div className="flex gap-1">
        {segments
          .filter((segment) => segment.weight > 0)
          .map((segment) => (
            <Bar key={segment.key} segment={segment} style={{ flex: share(segment) }} />
          ))}
      </div>
      <div aria-hidden className="text-muted flex flex-wrap justify-between gap-x-4 text-sm">
        {segments.map((segment) => (
          <span key={segment.key} className={segment.atEnd ? "last:ms-auto" : undefined}>
            {segment.name} <span>{segment.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
