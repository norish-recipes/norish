import type { CSSProperties, ReactNode } from "react";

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
 * One bar split into coloured segments sized by weight alone, each label under its own
 * segment; a zero weight draws no segment but keeps its label.
 */
export function ColumnSplitBar({ label, segments }: SplitBarProps) {
  return (
    <div aria-label={label} className="flex gap-1" role="img">
      {segments.map((segment) => (
        <div
          key={segment.key}
          aria-hidden
          className="flex min-w-0 flex-col gap-2 overflow-hidden"
          style={{ flex: segment.weight > 0 ? share(segment) : "0 0 auto" }}
        >
          {segment.weight > 0 ? <Bar segment={segment} /> : <span className="block h-2" />}
          {/* The value drops under the name in a narrow column, and each cuts off at its edge. */}
          <span className="flex flex-wrap items-baseline gap-x-1.5 pe-2 text-sm">
            <span className="text-muted max-w-full truncate">{segment.name}</span>
            <span className="max-w-full truncate font-semibold">{segment.value}</span>
          </span>
        </div>
      ))}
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
