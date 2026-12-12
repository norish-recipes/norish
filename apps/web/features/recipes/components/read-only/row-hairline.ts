import { hasRowHairline } from "@norish/shared-react/recipes";

/** The class that parts a row from the one above it. */
export const rowHairline = <T>(rows: T[], index: number, isHeading: (row: T) => boolean) =>
  hasRowHairline(rows, index, isHeading) ? "border-border border-t" : undefined;
