/** The room between two of a split bar's segments, which both apps draw as `gap-1`. */
export const SPLIT_BAR_GAP = 4;

/** The segments the bar draws; one of zero weight keeps only its label. */
export function drawnSegments<Segment extends { weight: number }>(segments: readonly Segment[]) {
  return segments.filter((segment) => segment.weight > 0);
}

/** `labelMargins` under the segments of a bar `width` wide. */
export function splitLabelMargins(
  weights: readonly number[],
  labelWidths: number[],
  labelGap: number,
  width: number
) {
  return labelMargins(segmentStarts(weights, width, SPLIT_BAR_GAP), labelWidths, labelGap, width);
}

/** Where each segment of a split bar `width` wide starts; a zero weight draws nothing. */
export function segmentStarts(weights: readonly number[], width: number, gap: number) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const drawn = weights.filter((weight) => weight > 0).length;
  const barWidth = width - gap * Math.max(drawn - 1, 0);
  let before = 0;
  let drawnBefore = 0;

  return weights.map((weight) => {
    const start = (total ? (before / total) * barWidth : 0) + gap * drawnBefore;

    before += weight;
    drawnBefore += weight > 0 ? 1 : 0;

    return start;
  });
}

/** Each label's left margin in a flex row, under its segment's start and pushed along only as far
 * as its neighbours need; null when the labels cannot share one line. */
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
