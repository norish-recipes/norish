/**
 * The lines at `toServings`, each positive amount scaled from `fromServings` and
 * rounded to four decimals, a range's upper amount too; the lines themselves when nothing changes.
 */
export function scaleIngredients<T extends { amount: number | null; amountMax?: number | null }>(
  lines: T[],
  fromServings: number,
  toServings: number
): T[] {
  if (!(fromServings > 0) || toServings === fromServings) return lines;

  const scale = (amount: number) =>
    Math.round((amount / fromServings) * toServings * 10000) / 10000;

  return lines.map((line) =>
    line.amount != null && line.amount > 0
      ? {
          ...line,
          amount: scale(line.amount),
          ...(line.amountMax != null && { amountMax: scale(line.amountMax) }),
        }
      : line
  );
}
