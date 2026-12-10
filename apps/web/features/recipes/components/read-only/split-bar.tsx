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
 * One bar split into coloured segments sized by weight alone. Its labels sit `under` their own
 * segment, or at the bar's two `ends`; a zero weight draws no segment but keeps its label.
 */
export function SplitBar({
  label,
  segments,
  labels,
}: {
  label: string;
  segments: SplitBarSegment[];
  labels: "under" | "ends";
}) {
  const barClass = (segment: SplitBarSegment) => `block h-2 rounded-full ${segment.colorClassName}`;

  if (labels === "under") {
    return (
      <div aria-label={label} className="flex gap-1" role="img">
        {segments.map((segment) => (
          <div
            key={segment.key}
            aria-hidden
            className="flex flex-col gap-2"
            style={{ flex: segment.weight > 0 ? `${segment.weight} 1 0%` : "0 0 auto" }}
          >
            {segment.weight > 0 ? (
              <span className={barClass(segment)} data-testid={segment.testId} />
            ) : (
              <span className="block h-2" />
            )}
            <span className="flex items-baseline gap-1.5 pe-2 text-sm whitespace-nowrap">
              <span className="text-muted">{segment.name}</span>
              <span className="font-semibold">{segment.value}</span>
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div aria-label={label} className="flex flex-col gap-2" role="img">
      <div className="flex gap-1">
        {segments
          .filter((segment) => segment.weight > 0)
          .map((segment) => (
            <span
              key={segment.key}
              className={barClass(segment)}
              data-testid={segment.testId}
              style={{ flex: `${segment.weight} 1 0%` }}
            />
          ))}
      </div>
      <div aria-hidden className="text-muted flex flex-wrap justify-between gap-x-4 text-sm">
        {segments.map((segment) => (
          // A cook time stays at the right end even with no prep beside it.
          <span key={segment.key} className={segment.key === "cook" ? "last:ms-auto" : undefined}>
            {segment.name} <span>{segment.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
