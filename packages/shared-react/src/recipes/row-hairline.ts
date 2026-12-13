/** Whether a hairline parts a row from the one above it; none directly touches a group heading. */
export const hasRowHairline = <T>(
  rows: readonly T[],
  index: number,
  isHeading: (row: T) => boolean = () => false
) => index > 0 && !isHeading(rows[index - 1]!);
