import type { ReactNode } from "react";

export type SplitBarSegment = {
  key: string;
  /** Its share of the bar, in any unit the segments share. */
  weight: number;
  colorClassName: string;
  name: ReactNode;
  value: ReactNode;
  testId?: string;
};

/**
 * One bar split into coloured segments sized by weight alone, with every name and value in a
 * row of their own beneath it; a zero weight draws no segment but keeps its label.
 */
export function SplitBar({ label, segments }: { label: string; segments: SplitBarSegment[] }) {
  return (
    <div aria-label={label} className="flex flex-col gap-2" role="img">
      <div className="flex gap-1">
        {segments
          .filter((segment) => segment.weight > 0)
          .map((segment) => (
            <span
              key={segment.key}
              className={`block h-2 rounded-full ${segment.colorClassName}`}
              data-testid={segment.testId}
              style={{ flex: `${segment.weight} 1 0%` }}
            />
          ))}
      </div>
      <div aria-hidden className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
        {segments.map((segment) => (
          <span key={segment.key} className="flex min-w-0 items-center gap-1.5">
            <span className={`size-2 shrink-0 rounded-full ${segment.colorClassName}`} />
            <span className="text-muted">{segment.name}</span>
            <span className="font-semibold">{segment.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
