import { hasRowHairline } from "@norish/shared-react/recipes";

const isHeading = (row: unknown) =>
  typeof row === "object" && row !== null && "kind" in row && row.kind === "heading";

/** The class that parts a card's row from the one above it. */
export const rowHairline = (rows: readonly unknown[], index: number) =>
  hasRowHairline(rows, index, isHeading) ? "border-separator border-t" : "";
