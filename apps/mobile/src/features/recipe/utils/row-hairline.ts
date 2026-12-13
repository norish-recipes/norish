import { hasRowHairline } from "@norish/shared-react/recipes";

/** The class that parts a row from the one above it, "" where none does. */
export const rowHairline = <T>(
  rows: readonly T[],
  index: number,
  isHeading?: (row: T) => boolean
) => (hasRowHairline(rows, index, isHeading) ? "border-separator border-t" : "");
