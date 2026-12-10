type FormatNumber = (value: number, options: { maximumFractionDigits: number }) => string;

/** The average and count beside the stars, or null where nobody has rated. */
export function ratingSummary(
  { averageRating, ratingCount }: { averageRating: number | null; ratingCount: number },
  formatNumber: FormatNumber
): { average: string; count: number } | null {
  if (ratingCount === 0 || averageRating === null) return null;

  return { average: formatNumber(averageRating, { maximumFractionDigits: 1 }), count: ratingCount };
}
