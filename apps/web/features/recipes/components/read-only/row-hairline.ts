/** The class that parts a row from the one above it; no hairline directly touches a group heading. */
export const rowHairline = <T>(rows: T[], index: number, isHeading: (row: T) => boolean) =>
  index > 0 && !isHeading(rows[index - 1]!) ? "border-border border-t" : undefined;
