/** How many of a line's names show whole: the most whose width, from `widthOf`, is within
 * `available`. Never none while there is a name: the first one then truncates. */
export function fittedNameCount(
  total: number,
  available: number,
  widthOf: (count: number) => number
): number {
  for (let count = total; count > 1; count--) {
    if (widthOf(count) <= available) return count;
  }

  return Math.min(total, 1);
}

/** The width a step's collapsed line takes: the overlapping icon stack, the names, then "+N"
 * (`more` is null with none left out). `icons` holds each named food's icon width, 0 for none. */
export function stepLineWidth({
  icons,
  overlap,
  gap,
  names,
  more,
}: {
  icons: readonly number[];
  overlap: number;
  gap: number;
  names: number;
  more: number | null;
}): number {
  const drawn = icons.filter(Boolean);
  const stack = drawn.length
    ? drawn.reduce((sum, width) => sum + width - overlap, overlap) + gap
    : 0;

  return stack + names + (more === null ? 0 : gap + more);
}
