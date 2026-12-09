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

/** One bar split into coloured segments, each with its name and value under it. */
export function SplitBar({ label, segments }: { label: string; segments: SplitBarSegment[] }) {
  return (
    <div aria-label={label} className="flex gap-1" role="img">
      {segments.map((segment) => (
        // A narrow segment widens to fit its label, so its value never overlaps the next.
        <div
          key={segment.key}
          className="flex min-w-fit flex-col gap-2"
          data-testid={segment.testId}
          style={{ flex: `${segment.weight} 1 0%` }}
        >
          <span className={`block h-2 rounded-full ${segment.colorClassName}`} />
          <span aria-hidden className="flex items-baseline gap-1.5 pr-3 text-sm">
            <span className="text-muted">{segment.name}</span>
            <span className="font-semibold">{segment.value}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
